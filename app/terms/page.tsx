import Link from "next/link";

export const metadata = { title: "NeuraMates 服务条款" };

export default function TermsPage() {
  return (
    <main style={{ maxWidth: 760, margin: "48px auto", padding: "0 24px", color: "#eee", fontFamily: "system-ui, sans-serif", lineHeight: 1.7 }}>
      <h1>NeuraMates 服务条款</h1>
      <p>NeuraMates 提供编码代理协作的任务分工、进度记录、消息交接和验收看板。你需要对提交到看板的内容负责，并遵守适用法律以及 OpenAI 和 ChatGPT 的使用规则。</p>
      <p>服务按现状提供。站点可能因维护、平台限制或网络故障暂时不可用。请勿在看板中提交密码、令牌、私钥或其他不应共享的秘密。</p>
      <p>你可以停止使用服务并通过支持页面请求处理你的数据。我们会在站点运营所需范围内保留记录，并按隐私政策处理删除请求。</p>
      <p><Link href="/">返回 NeuraMates</Link> · <Link href="/support">获取支持</Link></p>
    </main>
  );
}
