'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { getSupabaseBrowser } from '../lib/supabase-browser';

const ROOM_DEFAULT = 'HIDDEN';
const initialState = {
  round: 1,
  answer: '',
  revealed: false,
  words: [
    { id: 'w1', word: '책', pct: 92 },
    { id: 'w2', word: '공부', pct: 86 },
    { id: 'w3', word: '도서관', pct: 78 },
    { id: 'w4', word: '읽기', pct: 71 },
    { id: 'w5', word: '종이', pct: 48 }
  ],
  teams: [
    { id: 't1', name: '남청년', score: 0 },
    { id: 't2', name: '여청년', score: 0 }
  ],
  history: [],
  message: 'AI가 제시하는 연관성 힌트를 보고 숨겨진 단어를 맞혀보세요!'
};

function safeState(value) {
  if (!value || typeof value !== 'object') return initialState;
  return {
    ...initialState,
    ...value,
    words: Array.isArray(value.words) ? value.words : initialState.words,
    // 이전 4팀 데이터를 불러오면 2팀 대결로 전환하고 점수는 새로 시작합니다.
    teams: Array.isArray(value.teams) && value.teams.length === 2
      ? value.teams
      : initialState.teams.map(team => ({ ...team })),
    history: Array.isArray(value.history) ? value.history : []
  };
}

function HomeContent() {
  const params = useSearchParams();
  const isAdmin = params.get('mode') === 'admin';
  const room = (params.get('room') || ROOM_DEFAULT).toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 20);
  const [game, setGame] = useState(initialState);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pin, setPin] = useState('');
  const [draft, setDraft] = useState(initialState);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [roundPoints, setRoundPoints] = useState(['0', '0']);
  const supabase = useMemo(() => getSupabaseBrowser(), []);

  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    let alive = true;
    const load = async () => {
      const { data, error } = await supabase.from('game_public').select('state').eq('room_code', room).maybeSingle();
      if (!alive) return;
      if (!error && data?.state) {
        const next = safeState(data.state);
        setGame(next); if (!isAdmin) setDraft(next);
      }
      setLoading(false);
      setConnected(!error);
    };
    load();
    const channel = supabase.channel(`game-${room}`).on('postgres_changes', {
      event: '*', schema: 'public', table: 'game_public', filter: `room_code=eq.${room}`
    }, payload => {
      const next = safeState(payload.new?.state);
      setGame(next); if (!isAdmin) setDraft(next);
      setConnected(true);
    }).subscribe(status => setConnected(status === 'SUBSCRIBED'));
    return () => { alive = false; supabase.removeChannel(channel); };
  }, [supabase, room, isAdmin]);

  const notify = useCallback((message) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 2600);
  }, []);

  const loadPrivateState = async () => {
    if (!pin.trim()) { notify('진행자 PIN을 입력해 주세요.'); return; }
    setBusy(true);
    try {
      const response = await fetch('/api/admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin, room, action: 'load' }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '불러오기에 실패했습니다.');
      if (result.state) { const next = safeState(result.state); setDraft(next); setGame(next); setRoundPoints(['0', '0']); notify('저장된 게임을 불러왔습니다. 남청년·여청년 2팀 점수는 0점으로 전환됐습니다. 팀 이름 저장을 눌러 적용해 주세요.'); }
      else notify('저장된 게임이 없습니다. 새 문제를 입력해 주세요.');
    } catch (error) { notify(error.message); }
    finally { setBusy(false); }
  };

  const analyzeWord = async (wordId) => {
    if (!pin.trim()) { notify('먼저 진행자 PIN을 입력해 주세요.'); return; }
    const selected = draft.words.find(item => item.id === wordId);
    if (!draft.answer.trim()) { notify('숨겨진 정답을 먼저 입력해 주세요.'); return; }
    if (!selected?.word?.trim()) { notify('제시 단어를 먼저 입력해 주세요.'); return; }
    setBusy(true);
    try {
      const response = await fetch('/api/admin', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin, room, state: draft, action: 'analyze', wordId })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'AI 분석에 실패했습니다.');
      const normalized = safeState(result.state);
      setDraft(normalized); setGame(normalized);
      notify(`AI 분석 완료 · 연관성 ${result.analysis.score}%`);
    } catch (error) { notify(error.message); }
    finally { setBusy(false); }
  };

  const save = async (next, action = 'save') => {
    if (!pin.trim()) { notify('진행자 PIN을 입력해 주세요.'); return; }
    setBusy(true);
    try {
      const response = await fetch('/api/admin', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin, room, state: next, action })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '저장에 실패했습니다.');
      const normalized = safeState(result.state || next);
      setGame(normalized); setDraft(normalized); notify('저장 완료 · 프로젝터 화면에 반영됩니다.');
    } catch (error) { notify(error.message); }
    finally { setBusy(false); }
  };

  const updateDraft = (patch) => setDraft(current => ({ ...current, ...patch }));
  const updateWord = (id, patch) => updateDraft({ words: draft.words.map(w => w.id === id ? { ...w, ...patch } : w) });
  const updateTeam = (id, patch) => updateDraft({ teams: draft.teams.map(t => t.id === id ? { ...t, ...patch } : t) });
  const addWord = () => updateDraft({ words: [...draft.words, { id: `w${Date.now()}`, word: '', pct: 0 }] });
  const removeWord = (id) => updateDraft({ words: draft.words.filter(w => w.id !== id) });

  const reveal = () => save({ ...draft, revealed: !draft.revealed }, 'reveal');
  const addScores = () => {
    const teams = draft.teams.map((team, i) => ({ ...team, score: Number(team.score || 0) + Math.max(0, Number(roundPoints[i] || 0)) }));
    setRoundPoints(draft.teams.map(() => '0'));
    save({ ...draft, teams }, 'score');
  };
  const nextRound = () => {
    if (!draft.answer.trim()) { notify('다음 라운드로 넘어가기 전에 정답을 입력해 주세요.'); return; }
    const history = [...draft.history, { round: draft.round, answer: draft.answer, teams: draft.teams.map(t => ({ ...t })) }];
    save({ ...draft, history, round: draft.round + 1, answer: '', revealed: false, words: [{ id: `w${Date.now()}`, word: '', pct: 0 }], message: '새로운 히든 워드가 출제되었습니다!' }, 'next');
    setRoundPoints(draft.teams.map(() => '0'));
  };
  const resetGame = () => {
    if (!window.confirm('모든 라운드와 점수를 초기화할까요?')) return;
    save({ ...initialState, teams: draft.teams.map(t => ({ ...t, score: 0 })), round: 1 }, 'reset');
    setRoundPoints(draft.teams.map(() => '0'));
  };

  if (isAdmin) return <main className="admin-shell">
    <header className="admin-top"><div><div className="eyebrow">HIDDEN WORD GAME / CONTROL ROOM</div><h1>진행자 컨트롤</h1><p>이 화면에서 수정하고 저장하면 프로젝터 화면에 실시간 반영됩니다.</p></div><a className="outline-link" href={`/?room=${room}`} target="_blank">프로젝터 화면 열기 ↗</a></header>
    <section className="connection-row"><span className={connected ? 'dot on' : 'dot'} />{connected ? '서버 연결됨' : '서버 연결 대기'} <b>방 코드: {room}</b></section>
    {!supabase && <div className="warning">Supabase 환경변수가 아직 설정되지 않았습니다. README의 배포 설정을 먼저 완료해 주세요.</div>}
    <section className="admin-card"><h2>진행자 인증</h2><label>관리자 PIN<input type="password" value={pin} onChange={e => setPin(e.target.value)} placeholder="배포 환경변수 ADMIN_PIN" /></label><p className="hint">PIN은 서버에서 확인하며 브라우저에 저장하지 않습니다.</p><button className="secondary full" disabled={busy} onClick={loadPrivateState}>저장된 게임 불러오기</button></section>
    <section className="admin-card"><div className="card-heading"><h2>라운드 {draft.round} · 문제 설정</h2><span className="pill">{draft.revealed ? '정답 공개 중' : '정답 비공개'}</span></div><label>숨겨진 정답<input value={draft.answer} onChange={e => updateDraft({ answer: e.target.value, revealed: false })} placeholder="예: 가방" /></label><label>화면 안내 문구<input value={draft.message || ''} onChange={e => updateDraft({ message: e.target.value })} /></label><button className="primary full" disabled={busy} onClick={() => save(draft)}>문제 및 힌트 저장</button></section>
    <section className="admin-card"><div className="card-heading"><h2>AI 제시 단어 / 연관성</h2><button className="small-button" onClick={addWord}>＋ 단어 추가</button></div><p className="hint">제시 단어를 입력한 뒤 AI 분석 버튼을 누르면 정답과의 의미적 연관성을 자동 계산합니다.</p>{draft.words.map((word, index) => <div className="word-edit" key={word.id}><span className="row-number">{index + 1}</span><input aria-label="제시 단어" value={word.word} onChange={e => updateWord(word.id, { word: e.target.value })} placeholder="제시 단어"/><input className="percent-input" aria-label="연관성 퍼센트" type="number" min="0" max="100" value={word.pct} onChange={e => updateWord(word.id, { pct: e.target.value })}/><span>%</span><button className="small-button" disabled={busy} onClick={() => analyzeWord(word.id)}>AI 분석</button><button className="icon-button" onClick={() => removeWord(word.id)} aria-label="삭제">×</button>{word.reason && <small className="hint" style={{gridColumn:'2 / -1'}}>AI 평가: {word.reason}</small>}</div>)}<button className="primary full" disabled={busy} onClick={() => save(draft)}>힌트 변경 저장</button></section>
    <section className="admin-card"><h2>정답 공개</h2><p className="hint">프로젝터에 정답을 공개하거나 다시 숨깁니다.</p><button className={draft.revealed ? 'secondary full' : 'reveal full'} disabled={busy || !draft.answer.trim()} onClick={reveal}>{draft.revealed ? '정답 다시 숨기기' : '정답 공개하기'}</button></section>
    <section className="admin-card"><h2>팀별 점수 관리</h2><p className="hint">획득 점수를 입력하고 누적 버튼을 누르세요.</p>{draft.teams.map((team, i) => <div className="team-edit" key={team.id}><div className="team-label"><input value={team.name} onChange={e => updateTeam(team.id, { name: e.target.value })}/><b>누적 {team.score}점</b></div><label>이번 라운드 획득 점수<input type="number" value={roundPoints[i] ?? '0'} onChange={e => setRoundPoints(old => old.map((v, j) => i === j ? e.target.value : v))}/></label></div>)}<div className="button-row"><button className="secondary" disabled={busy} onClick={() => save(draft)}>팀 이름 저장</button><button className="primary" disabled={busy} onClick={addScores}>점수 누적</button></div></section>
    <section className="admin-card"><h2>라운드 관리</h2><div className="button-row"><button className="primary" disabled={busy} onClick={nextRound}>다음 라운드 시작 →</button><button className="danger" disabled={busy} onClick={resetGame}>전체 초기화</button></div><p className="hint">다음 라운드 시작 시 현재 정답과 팀 점수가 기록됩니다.</p></section>
    {toast && <div className="toast">{toast}</div>}
  </main>;

  const sortedTeams = [...game.teams].sort((a, b) => Number(b.score) - Number(a.score));
  return <main className="projector-shell">
    <div className="ambient ambient-one"/><div className="ambient ambient-two"/>
    <header className="projector-header"><div className="brand"><span className="brand-icon">⌕</span><div><h1>히든 워드 게임</h1><small>HIDDEN WORD GAME</small></div></div><div className="round-pill">ROUND {game.round}</div></header>
    <section className="hero"><div className="robot">🤖</div><div><p>{game.message || 'AI가 제시하는 연관성 힌트를 보고'}</p><strong>숨겨진 단어를 맞혀보세요!</strong></div></section>
    <section className="main-grid"><div className="answer-panel"><div className="panel-title">이번 문제의 정답은?</div><div className="answer-cards">{game.revealed ? <div className="answer-reveal">{game.answer || '정답 미입력'}</div> : <><div>?</div><div>?</div><div>?</div></>}</div><div className="answer-caption">{game.revealed ? '정답 공개!' : '팀원들과 함께 정답을 추리해 보세요'}</div></div>
      <div className="hint-panel"><div className="hint-heading"><span>제시 단어</span><span>연관성 %</span></div><div className="hint-list">{game.words.map((word, i) => <div className="hint-row" key={word.id || i}><b>{word.word || ' '}</b><div className="bar-track"><div className="bar-fill" style={{ width: `${Math.max(0, Math.min(100, Number(word.pct) || 0))}%` }}/></div><strong>{Number(word.pct) || 0}%</strong></div>)}</div></div></section>
    <section className="score-grid">{game.teams.map((team, i) => <div className="score-card" key={team.id} style={{ '--team-color': ['#19a9ff', '#ed37d5'][i % 2] }}><div className="score-name">♟ {team.name}</div><div className="score-value">{team.score}</div></div>)}</section>
    <footer className="projector-footer"><span className={connected ? 'live-dot' : 'live-dot offline'}/>{connected ? 'LIVE · 실시간 연결' : loading ? '연결 중…' : '서버 연결 대기'}<span>ROOM {room}</span></footer>
    {toast && <div className="toast">{toast}</div>}
  </main>;
}

export default function Home() { return <Suspense fallback={<div className="loading-screen">히든 워드 게임을 준비하고 있습니다…</div>}><HomeContent /></Suspense>; }
