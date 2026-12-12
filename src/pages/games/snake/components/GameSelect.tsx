"use client";

import * as React from "react";
import { Link } from "react-router";
import { Button, buttonVariants } from "@/components/ui/button";
import { ArrowRight, Trophy, BookOpen, Zap, RefreshCw } from "lucide-react";
import Leaderboard from "./Leaderboard";
import VocabularyManager from "./VocabularyManager";
import { fetchOrMock } from "../../../../lib/api";

type TabType = "games" | "vocabulary" | "leaderboard";

interface LeaderboardEntry {
  id: string;
  studentName: string;
  studentCode: string;
  className: string;
  score: number;
  gameDuration: number;
  playedAt: string;
  rank: number;
  isCurrentUser: boolean;
}

// Dev-only fallback so the leaderboard demo stays populated without a backend;
// production shows real rows (or an empty state), never these names.
const MOCK_LEADERBOARD: LeaderboardEntry[] = [
  { id: "1", studentName: "John Doe", studentCode: "STU001", className: "GED-A", score: 250, gameDuration: 180, playedAt: new Date().toISOString(), rank: 1, isCurrentUser: false },
  { id: "2", studentName: "Jane Smith", studentCode: "STU002", className: "GED-A", score: 200, gameDuration: 150, playedAt: new Date().toISOString(), rank: 2, isCurrentUser: false },
  { id: "3", studentName: "Bob Johnson", studentCode: "STU003", className: "GED-B", score: 150, gameDuration: 120, playedAt: new Date().toISOString(), rank: 3, isCurrentUser: false },
];

export default function GameSelect() {
  const [activeTab, setActiveTab] = React.useState<TabType>("games");
  const [timeRange, setTimeRange] = React.useState<"TODAY" | "WEEK" | "MONTH" | "ALL_TIME">("WEEK");
  const [loading, setLoading] = React.useState(false);
  const [leaderboard, setLeaderboard] = React.useState<LeaderboardEntry[]>([]);
  const [boardMode, setBoardMode] = React.useState<"CLASSIC" | "VOCABULARY">("CLASSIC");

  const [refreshKey, setRefreshKey] = React.useState(0);
  const refreshLeaderboard = React.useCallback(() => setRefreshKey((k) => k + 1), []);

  // Load the real leaderboard from the API whenever the tab is opened, the
  // time range / mode changes, or a refresh is requested.
  React.useEffect(() => {
    if (activeTab !== "leaderboard") return;
    let active = true;
    setLoading(true);
    (async () => {
      try {
        const { data } = await fetchOrMock<{ leaderboard: LeaderboardEntry[] }>(
          `/api/snake-game/leaderboard?gameMode=${boardMode}&timeRange=${timeRange}&limit=20`,
          () => ({ leaderboard: MOCK_LEADERBOARD }),
          { emptyWhen: (d) => !d?.leaderboard }
        );
        if (active) setLeaderboard(data.leaderboard ?? []);
      } catch {
        if (active) setLeaderboard([]);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [activeTab, timeRange, boardMode, refreshKey]);

  // Auto-refresh when the student returns to this tab/window after playing, so
  // a score they just earned shows up without a manual reload.
  React.useEffect(() => {
    if (activeTab !== "leaderboard") return;
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshLeaderboard();
    };
    window.addEventListener("focus", refreshLeaderboard);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", refreshLeaderboard);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [activeTab, refreshLeaderboard]);

  return (
    <div className="space-y-5">
      <div className="gh-filters" role="group" aria-label="Snake sections">
        <button type="button" aria-pressed={activeTab === "games"} onClick={() => setActiveTab("games")}><Zap size={17} /> Game modes</button>
        <button type="button" aria-pressed={activeTab === "vocabulary"} onClick={() => setActiveTab("vocabulary")}><BookOpen size={17} /> Vocabulary</button>
        <button type="button" aria-pressed={activeTab === "leaderboard"} onClick={() => setActiveTab("leaderboard")}><Trophy size={17} /> Leaderboard</button>
      </div>
      {activeTab === "games" && (
        <section className="gl-section" aria-labelledby="snake-mode">
          <h2 id="snake-mode">Choose a mode</h2>
          <div className="gl-columns">
            <article className="gl-panel">
              <Zap size={25} className="text-primary" aria-hidden="true" />
              <h3 className="mt-3 text-lg font-bold">Multiplayer Neon Snake</h3>
              <p className="mt-1 text-muted-foreground">Collect energy, grow longer, and outmaneuver other players in a live 3D arena.</p>
              <Link to="/games/snake/play?mode=classic" className={buttonVariants({ className: "gl-submit mt-4" })}>Play Neon Snake <ArrowRight size={17} /></Link>
            </article>
            <article className="gl-panel">
              <BookOpen size={25} className="text-primary" aria-hidden="true" />
              <h3 className="mt-3 text-lg font-bold">Vocabulary Snake</h3>
              <p className="mt-1 text-muted-foreground">Each piece of food is a vocabulary word from your dictionary.</p>
              <Link to="/games/snake/play?mode=vocabulary" className={buttonVariants({ className: "gl-submit mt-4" })}>Play Vocabulary Snake <ArrowRight size={17} /></Link>
            </article>
          </div>
        </section>
      )}

      {activeTab === "vocabulary" && (
        <div className="gl-legacy-panel"><VocabularyManager teacherView={true} /></div>
      )}

      {activeTab === "leaderboard" && (
        <div className="gl-legacy-panel">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-semibold text-white">Class Leaderboard</h2>
            <div className="flex gap-2">
              <Button
                aria-pressed={boardMode === "CLASSIC"}
                variant={boardMode === "CLASSIC" ? "default" : "outline"}
                size="sm"
                onClick={() => setBoardMode("CLASSIC")}
              >
                <Zap className="size-4 mr-1" /> Neon
              </Button>
              <Button
                aria-pressed={boardMode === "VOCABULARY"}
                variant={boardMode === "VOCABULARY" ? "default" : "outline"}
                size="sm"
                onClick={() => setBoardMode("VOCABULARY")}
              >
                <BookOpen className="size-4 mr-1" /> Vocabulary
              </Button>
              <Button aria-label="Refresh" variant="outline" size="sm" onClick={refreshLeaderboard} disabled={loading} title="Refresh">
                <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>
          <Leaderboard
            title={boardMode === "VOCABULARY" ? "Top Vocabulary Players" : "Top Snake Players"}
            entries={leaderboard}
            timeRange={timeRange}
            setTimeRange={setTimeRange}
            loading={loading}
          />
        </div>
      )}
    </div>
  );
}
