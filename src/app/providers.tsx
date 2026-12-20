"use client";
import React, { ReactNode, Suspense, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import useTrackUserAgent from "@/hooks/useTrackUserAgent";

interface ProvidersProps {
  children: ReactNode;
  user_agent_id?: string;
}

function UserAgentTracker({ user_agent_id }: { user_agent_id?: string }) {
  useTrackUserAgent(user_agent_id);
  return null;
}

function Providers({ children, user_agent_id }: ProvidersProps) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 45 * 1000,
            refetchOnWindowFocus: true,
            refetchOnReconnect: true,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={client}>
      <Suspense fallback={null}>
        <UserAgentTracker user_agent_id={user_agent_id} />
      </Suspense>
      {children}
    </QueryClientProvider>
  );
}

export default Providers;
