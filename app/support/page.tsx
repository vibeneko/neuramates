import Link from "next/link";

export const metadata = { title: "NeuraMates 支持" };

export default function SupportPage() {
  return (
    <main style={{ maxWidth: 760, margin: "48px auto", padding: "0 24px", color: "#eee", fontFamily: "system-ui, sans-serif", lineHeight: 1.7 }}>
      <h1>NeuraMates 支持</h1>
      <p>遇到登录、看板或 MCP 连接问题时，请在 GitHub 仓库提交 issue，并附上可复现步骤、浏览器或客户端版本和不含敏感信息的错误文本。</p>
      <p><a href="https://github.com/vibeneko/neuramates/issues">打开 GitHub Issues</a></p>
      <p><Link href="/">返回 NeuraMates</Link> · <Link href="/privacy">隐私政策</Link> · <Link href="/terms">服务条款</Link></p>
    </main>
  );
}
