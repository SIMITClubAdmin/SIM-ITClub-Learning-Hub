import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth/AuthForm";
import { BigLock } from "@/components/auth/BigLock";
import { LeaderboardPlanet, type LeaderboardEntry } from "@/components/leaderboard/LeaderboardPlanet";
import { cleanTagline, rankedRows, sortBoard, type BoardRow } from "@/lib/leaderboard";
import { EQUIPPED_KEY, equippedTitle, titleText, TITLES_KEY } from "@/lib/skull-trials";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Leaderboard · ITCamp Learning Hub" };
export const instant = false;

// Made-up names to preview the layout with ?demo, until real scores exist.
const DEMO: LeaderboardEntry[] = [
  { name: "Astro Ada", score: 1240, tagline: "Commit early, push often", title: titleText("intermediate") },
  { name: "Byte Ben", score: 1105, tagline: "Merge conflicts fear me", title: titleText("amateur") },
  { name: "Comet Cass", score: 980, tagline: "git push --to-the-moon", title: titleText("novice") },
  { name: "Dev Dana", score: 760 },
  { name: "Echo Eli", score: 540 },
  { name: "Flux Fay", score: 495 },
  { name: "Glitch Gus", score: 430 },
  { name: "Hex Hana", score: 380 },
  { name: "Ion Ivy", score: 290 },
  { name: "Jet Jo", score: 210 },
];

export default async function LeaderboardPage({ searchParams }: PageProps<"/leaderboard">) {
  const { demo } = await searchParams;
  // One point per correct answer in each member's best attempt, over every quiz. Admins left out (see get_leaderboard).
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const membership = user ? await supabase.schema("public").rpc("is_active_club_member") : null;
  if (membership?.error) console.error("Could not verify leaderboard membership:", membership.error.message);
  if (membership?.data !== true) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 items-center px-4 py-12">
        <section className="w-full border border-violet bg-bg/90 p-6 shadow-[0_0_60px_10px_rgb(109_74_255_/_0.25)] sm:p-8">
          <BigLock />
          <p className="mt-4 font-mono text-xs tracking-wider text-accent uppercase">Members only</p>
          <p className="mt-1 mb-6 text-dim">
            {membership?.error
              ? "We couldn’t verify your club membership. Please try again."
              : "An active SIM IT Club account is required to see the leaderboard. Lessons and challenges are open to everyone."}
          </p>
          {user ? (
            <Link href="/" className="font-semibold text-accent underline underline-offset-4">
              Return to the Learning Hub
            </Link>
          ) : (
            <AuthForm mode="login" next="/leaderboard" />
          )}
        </section>
      </main>
    );
  }

  const { data, error } =
    demo !== undefined ? { data: null, error: null } : await supabase.rpc("get_leaderboard");
  if (error) {
    if (error.code !== "42501") console.error("Could not load the leaderboard:", error.message);
    return (
      <main className="mx-auto max-w-md px-4 py-12">
        <p>The leaderboard is unavailable. Please try again.</p>
      </main>
    );
  }
  let entries: LeaderboardEntry[] = DEMO;
  if (demo === undefined) {
    // The testing group (group 8) is left out.
    const rows = sortBoard(rankedRows(data as BoardRow[] | null));
    // Only the top 3 show a tagline and a Skull title: an incentive to climb.
    const extras = await topExtras(rows.slice(0, 3).map((r) => r.display_name));
    entries = rows.map((row, i) => ({
      name: row.display_name,
      score: row.points,
      tagline: i < 3 ? extras.get(row.display_name)?.tagline : undefined,
      title: i < 3 ? extras.get(row.display_name)?.title : undefined,
    }));
  }
  return (
    <main className="flex w-full flex-1 flex-col">
      <LeaderboardPlanet entries={entries} />
    </main>
  );
}

/**
 * The taglines and equipped Skull titles the top 3 set on their account page. They live in each
 * member's auth profile, which only the server's admin client can read for other people. A title
 * shows only if the member has unlocked it.
 */
async function topExtras(names: string[]) {
  const found = new Map<string, { tagline?: string; title?: string }>();
  const admin = createAdminClient();
  if (!admin || names.length === 0) return found;
  try {
    const { data } = await admin.from("learners").select("user_id, display_name").in("display_name", names);
    const rows = (data ?? []) as { user_id: string; display_name: string }[];
    await Promise.all(
      rows.map(async (row) => {
        const { data: result } = await admin.auth.admin.getUserById(row.user_id);
        const meta = result.user?.user_metadata;
        const tagline = cleanTagline(meta?.hub_tagline);
        const title = equippedTitle(meta?.[EQUIPPED_KEY], meta?.[TITLES_KEY]);
        if (tagline || title) found.set(row.display_name, { tagline: tagline || undefined, title: title ? titleText(title) : undefined });
      }),
    );
  } catch (error) {
    // The board still shows without taglines and titles.
    console.error("leaderboard: could not read taglines and titles", error);
  }
  return found;
}
