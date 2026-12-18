import { notFound } from "next/navigation";
import { getMatch } from "@/app/actions";
import { Match } from "@/components/Match";

export default async function MatchPage({ params }: PageProps<"/match/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const view = await getMatch(id);
  if (!view) notFound();
  return <Match id={id} initial={view} />;
}
