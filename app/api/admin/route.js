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
