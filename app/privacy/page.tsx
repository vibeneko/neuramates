import Link from "next/link";

export const metadata = { title: "NeuraMates 隐私政策" };

export default function PrivacyPage() {
  return (
    <main style={{ maxWidth: 760, margin: "48px auto", padding: "0 24px", color: "#eee", fontFamily: "system-ui, sans-serif", lineHeight: 1.7 }}>
      <h1>NeuraMates 隐私政策</h1>
      <p>NeuraMates 使用 ChatGPT Sites 提供的登录身份标识来区分用户。你创建的协作任务、成员、消息和状态只按该站点提供的用户标识保存，并只返回给同一用户。</p>
      <p>我们不会把这些记录出售给第三方，也不会把登录令牌写入任务、图表或普通日志。OpenAI Sites 会处理站点访问、身份注入和基础设施安全。</p>
      <p>如需删除或导出你的看板记录，请通过支持页面联系我们，并说明你的账号邮箱和任务标识。我们会在核实身份后处理请求。</p>
      <p><Link href="/">返回 NeuraMates</Link> · <Link href="/support">获取支持</Link></p>
    </main>
  );
}
