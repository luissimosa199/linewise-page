import { requireToken } from "@/utils/auth";
import { redirect } from "next/navigation";
import React from "react";
import StatCard from "@/components/StatCard";
import { Statistic, StatisticId } from "@/types";
import BarChart from "@/components/BarChart";

const LINEWISE_APP_URL = process.env.NEXT_PUBLIC_LINEWISE_APP_URL as string;

export const dynamic = "force-dynamic";

const StatsPage = async () => {
  const token = await requireToken();
  const response = await fetch(`${LINEWISE_APP_URL}/stats/mainStats`, {
    cache: "no-store",
    headers: { Authorization: `Bearer ${token}` },
  });

  if (response.status === 401) redirect("/login");
  if (!response.ok) {
    console.log("error", response.statusText);
    return (
      <p className="text-center mt-4">
        No se pudieron cargar las estadísticas.
      </p>
    );
  }

  const allStats = (await response.json()) as Statistic[];

  const extractStat = (id: StatisticId): Statistic | null => {
    return allStats.find((e: Statistic) => e.id === id) ?? null;
  };

  const MOST_FREQUENTLY_BOUGHT_ITEM = extractStat(
    StatisticId.MOST_FREQUENTLY_BOUGHT_ITEM
  );

  return (
    <div>
      <ul className="flex flex-col justify-center items-center gap-y-4 mt-4">
        <li className="md:w-1/2 w-full ">
          {MOST_FREQUENTLY_BOUGHT_ITEM && (
            <BarChart data={MOST_FREQUENTLY_BOUGHT_ITEM} />
          )}
        </li>

        {allStats.map((stat: Statistic) => {
          return (
            <li key={stat.id}>
              <StatCard stat={stat} />
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default StatsPage;
