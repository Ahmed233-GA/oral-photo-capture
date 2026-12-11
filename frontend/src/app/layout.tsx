import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "تصوير الأسنان خطوة بخطوة",
  description:
    "صفحة إرشادية لتصوير الفم والأسنان بسهولة باستخدام الكاميرا أو رفع الصور مع حفظ آمن على حساب المريض.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl">
      <body className="min-h-screen font-sans antialiased">{children}</body>
    </html>
  );
}
