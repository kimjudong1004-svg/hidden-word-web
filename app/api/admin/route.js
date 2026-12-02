import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  try {
    const body = await request.json();
    const { pin, room, state } = body;
    if (!process.env.ADMIN_PIN || pin !== process.env.ADMIN_PIN) {
      return NextResponse.json({ error: '관리자 PIN이 올바르지 않습니다.' }, { status: 401 });
    }
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return NextResponse.json({ error: '서버의 Supabase 환경변수가 설정되지 않았습니다.' }, { status: 500 });
    }
    const roomCode = String(room || 'HIDDEN').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 20);
    if (!roomCode) return NextResponse.json({ error: '방 코드가 올바르지 않습니다.' }, { status: 400 });
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false }
    });
    if (body.action === 'load') {
      const { data, error } = await supabase.from('games').select('state').eq('room_code', roomCode).maybeSingle();
      if (error) throw error;
      return NextResponse.json({ ok: true, state: data?.state || null });
    }
    if (!state || typeof state !== 'object') {
      return NextResponse.json({ error: '방 코드 또는 게임 데이터가 올바르지 않습니다.' }, { status: 400 });
    }

    // AI 의미 분석: 정답은 서버에서만 읽고 브라우저 공개 상태에는 전달하지 않습니다.
    if (body.action === 'analyze') {
      if (!process.env.OPENAI_API_KEY) {
        return NextResponse.json({ error: 'Vercel 환경변수 OPENAI_API_KEY가 설정되지 않았습니다.' }, { status: 500 });
      }
      const wordId = String(body.wordId || '');
      const target = Array.isArray(state.words) ? state.words.find(item => item.id === wordId) : null;
      const answer = String(state.answer || '').trim();
      const candidate = String(target?.word || '').trim();
      if (!answer) return NextResponse.json({ error: '먼저 숨겨진 정답을 입력하고 저장해 주세요.' }, { status: 400 });
      if (!candidate) return NextResponse.json({ error: '연관성을 계산할 제시 단어를 입력해 주세요.' }, { status: 400 });
      const aiResponse = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
          instructions: '너는 한국어 히든 워드 게임의 의미 연관성 채점자다. 숨겨진 정답과 제시 단어 사이의 의미적 연관성을 평가한다. 직접적인 동의어·상하위어·용도·재료·장소·상황·기능·문화적 연상 등을 고려한다. 단순히 같은 주제라는 이유만으로 높은 점수를 주지 말고, 일반 참가자가 얼마나 자연스럽게 정답을 떠올릴 수 있는지 기준으로 0~100 정수 점수를 매긴다. 점수는 일관되고 공정하게 평가하며 정답을 답변에 노출하지 않는다. 이유는 짧은 한국어 한 문장으로 작성한다.',
          input: `숨겨진 정답: ${answer}\n제시 단어: ${candidate}\n이 제시 단어가 정답을 떠올리게 하는 정도를 평가해 줘.`,
          text: { format: { type: 'json_schema', name: 'word_relatedness', strict: true, schema: {
            type: 'object', additionalProperties: false,
            properties: { score: { type: 'integer', minimum: 0, maximum: 100 }, reason: { type: 'string' } },
            required: ['score', 'reason']
          } } }
        })
      });
      const aiData = await aiResponse.json();
      if (!aiResponse.ok) throw new Error(aiData.error?.message || 'AI 연관성 분석에 실패했습니다.');
      const outputText = (aiData.output || []).flatMap(item => item.content || []).find(item => item.type === 'output_text')?.text;
      if (!outputText) throw new Error('AI 분석 결과를 읽지 못했습니다. 다시 시도해 주세요.');
      const analysis = JSON.parse(outputText);
      const nextState = { ...state, words: state.words.map(item => item.id === wordId ? { ...item, pct: Math.max(0, Math.min(100, analysis.score)), reason: analysis.reason } : item) };
      const updatedAt = new Date().toISOString();
      const { error: privateError } = await supabase.from('games').upsert({ room_code: roomCode, state: nextState, updated_at: updatedAt }, { onConflict: 'room_code' });
      if (privateError) throw privateError;
      const publicState = { ...nextState, answer: nextState.revealed ? nextState.answer : '' };
      const { error: publicError } = await supabase.from('game_public').upsert({ room_code: roomCode, state: publicState, updated_at: updatedAt }, { onConflict: 'room_code' });
      if (publicError) throw publicError;
      return NextResponse.json({ ok: true, state: nextState, analysis: { score: analysis.score, reason: analysis.reason } });
    }

    const updatedAt = new Date().toISOString();
    const { error: privateError } = await supabase.from('games').upsert({ room_code: roomCode, state, updated_at: updatedAt }, { onConflict: 'room_code' });
    if (privateError) throw privateError;
    // 공개 화면용 데이터에는 정답을 공개한 경우에만 포함합니다.
    const publicState = { ...state, answer: state.revealed ? state.answer : '' };
    const { error: publicError } = await supabase.from('game_public').upsert({ room_code: roomCode, state: publicState, updated_at: updatedAt }, { onConflict: 'room_code' });
    if (publicError) throw publicError;
    return NextResponse.json({ ok: true, state });
  } catch (error) {
    return NextResponse.json({ error: error.message || '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
