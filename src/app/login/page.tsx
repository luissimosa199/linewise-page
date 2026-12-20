import { AuthForm } from "./Public";

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ registered?: string; reset?: string }>;
}) {
  const params = await searchParams;
  return (
    <AuthForm
      registered={params.registered === "1"}
      reset={params.reset === "1"}
    />
  );
}
