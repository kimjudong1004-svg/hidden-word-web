# 히든 워드 게임 — 빔프로젝터 중심 실시간 웹앱

진행자 PC에서 문제·힌트·정답·팀 점수를 조작하고, 빔프로젝터 화면은 Supabase Realtime으로 자동 갱신되는 Next.js 앱입니다. 참가자는 휴대폰 접속 없이 화면을 보며 함께 추리합니다.

## 화면 주소
- 프로젝터: `https://배포주소.vercel.app/?room=HIDDEN`
- 진행자: `https://배포주소.vercel.app/?mode=admin&room=HIDDEN`

`HIDDEN`은 게임 방 코드입니다. 다른 방을 쓰려면 두 주소의 `room` 값을 똑같이 바꾸세요.

## 1. Supabase 준비
1. https://supabase.com 에서 새 프로젝트를 만듭니다.
2. 프로젝트의 **SQL Editor**를 엽니다.
3. `supabase/schema.sql` 내용을 붙여 넣고 실행합니다.
4. **Project Settings → API**에서 Project URL, anon/public key, service_role key를 확인합니다.
5. service_role key는 절대로 브라우저 코드나 공개 저장소에 넣지 마세요.

## 2. Vercel 배포
1. 이 프로젝트 폴더를 GitHub 저장소에 올립니다.
2. https://vercel.com 에서 해당 저장소를 Import 합니다.
3. Framework는 Next.js로 자동 인식됩니다.
4. Vercel 프로젝트의 **Settings → Environment Variables**에 아래 값을 등록합니다.
   - `NEXT_PUBLIC_SUPABASE_URL` = Supabase Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = Supabase anon/public key
   - `SUPABASE_SERVICE_ROLE_KEY` = Supabase service_role key (**서버 전용 비밀값**)
   - `ADMIN_PIN` = 진행자만 아는 별도 PIN
   - `OPENAI_API_KEY` = OpenAI API 키 (AI 의미 분석용, 서버 전용 비밀값)
   - `OPENAI_MODEL` = `gpt-4o-mini` (선택 사항)
5. Deploy를 누릅니다. 환경변수를 나중에 수정했다면 Redeploy가 필요합니다.

## 3. 행사 당일 사용
1. 노트북에서 `/?mode=admin&room=HIDDEN`을 엽니다.
2. `ADMIN_PIN`에 설정한 PIN을 입력합니다.
3. 별도 창이나 프로젝터에 `/?room=HIDDEN`을 전체 화면으로 띄웁니다.
4. 진행자 화면에서 정답을 입력한 뒤 각 제시 단어 옆의 **AI 분석**을 누르면 연관성 점수가 자동 계산·저장됩니다. 필요하면 점수를 직접 수정할 수도 있습니다. 팀 이름과 점수도 편집할 수 있습니다.
5. 저장/정답 공개/점수 누적/다음 라운드 버튼을 누르면 프로젝터가 자동으로 갱신됩니다.

## 개발 PC에서 실행
Node.js 18.17 이상 권장.

```bash
npm install
cp .env.example .env.local
# .env.local에 Supabase 값과 ADMIN_PIN 입력
npm run dev
```

브라우저에서 `http://localhost:3000`을 엽니다.

## 보안 및 운영 메모
- 프로젝터 화면은 공개 읽기 전용입니다. 정답은 공개 버튼을 누르기 전까지 화면에 표시되지 않습니다.
- 쓰기는 Next.js 서버 API에서만 수행하며 `SUPABASE_SERVICE_ROLE_KEY`는 서버 환경변수로만 사용합니다.
- `ADMIN_PIN`은 행사 전에 충분히 추측하기 어려운 값으로 바꾸고 외부에 공유하지 마세요.
- `OPENAI_API_KEY`는 Vercel 환경변수에만 등록하고 GitHub 코드나 브라우저에 절대 넣지 마세요. OpenAI API 사용량에 따라 비용이 발생할 수 있습니다.
- 인터넷 연결이 끊기면 실시간 갱신이 멈춥니다. 행사장 Wi-Fi/핫스팟을 미리 점검하세요.
- 공개 프로젝터 상태와 비공개 정답은 별도 테이블로 분리해 정답이 공개 전에 브라우저로 전달되지 않도록 했습니다. 이 기본 버전은 게임 상태를 한 행에 저장합니다. 한 번에 한 게임 방을 진행하는 소규모 행사에 적합합니다.


### AI 의미 분석 (Groq)
Vercel 환경변수에 `GROQ_API_KEY`를 추가하세요. 기본 모델은 `openai/gpt-oss-20b`이며 필요하면 `GROQ_MODEL`로 변경할 수 있습니다. Groq API 사용량에는 무료 티어 한도가 적용됩니다.
