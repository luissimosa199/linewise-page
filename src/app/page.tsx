import { getSessionToken } from "@/utils/auth";
import { Welcome } from "./login/Public";

export default async function Home() {
  return <Welcome signedIn={Boolean(await getSessionToken())} />;
}
