import './globals.css';

export const metadata = {
  title: '히든 워드 게임 | 프로젝터 진행판',
  description: '진행자 PC에서 조작하고 빔프로젝터에 실시간으로 표시하는 히든 워드 게임'
};

export default function RootLayout({ children }) {
  return <html lang="ko"><body>{children}</body></html>;
}
