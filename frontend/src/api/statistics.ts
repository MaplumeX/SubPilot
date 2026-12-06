import api from "./client";
import type { StatisticsOverview, StatisticsQuery } from "./types";

export async function getStatistics(
  params?: StatisticsQuery,
  signal?: AbortSignal
): Promise<StatisticsOverview> {
  const { data } = await api.get<StatisticsOverview>("/statistics", {
    params,
    signal,
  });
  return data;
}
