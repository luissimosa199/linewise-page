import { AuthForm } from "./Public";

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ registered?: string }>;
}) {
  return <AuthForm registered={(await searchParams).registered === "1"} />;
}
