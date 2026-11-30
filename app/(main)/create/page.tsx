import type { Metadata } from "next";
import { CreateToken } from "@/features";

export const metadata: Metadata = {
  title: "Launch a token | MoonPie",
  description: "Choose a blockchain and prepare your token launch on MoonPie.",
};

export default function CreateTokenPage() {
  return <CreateToken />;
}
