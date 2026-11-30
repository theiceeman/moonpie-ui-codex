import AppLayout from "@/components/layout";

export default function MainLayout({ children }: LayoutProps<"/">) {
  return <AppLayout>{children}</AppLayout>;
}
