import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "NeuraMates · 像素协作看板",
  description: "查看多智能体的分工、交接与独立验收记录。",
  icons: { icon: "/favicon.svg" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}


