import React, { useState } from 'react';
import {
  Award,
  BookOpen,
  Check,
  Download,
  ExternalLink,
  FileText,
  PlayCircle,
  RotateCw,
  Shuffle,
  Trophy,
} from 'lucide-react';
import { CourtZoneDiagram } from './CourtZoneDiagram';
import { exportSwissGuidePdf } from '../lib/pdfExport';

const WALKTHROUGH_VIDEO_URL =
  '/assets/aistudio/7_PD_Carnival_2026__Mastering_the_Basketball_Shooting_Challenge_ccc9b793.mp4';

export const RulesGuidePage: React.FC = () => {
  const [videoError, setVideoError] = useState(false);
  const [videoReloadKey, setVideoReloadKey] = useState(0);
  const [swissPdfSaved, setSwissPdfSaved] = useState(false);

  const handleReloadVideo = () => {
    setVideoError(false);
    setVideoReloadKey((k) => k + 1);
  };

  const handleDownloadSwissGuide = () => {
    exportSwissGuidePdf();
    setSwissPdfSaved(true);
    window.setTimeout(() => setSwissPdfSaved(false), 2600);
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header & Official PDF Downloads */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#E5E2D9] pb-5 sm:pb-6">
        <div>
          <div className="text-xs text-[#64707E] mb-1">
            7PD Sports Committee · Official Event Handbook
          </div>
          <h1 className="text-2xl sm:text-4xl font-bold text-[#22364D] tracking-tight">
            Basketball Shooting Challenge Rules & Guide
          </h1>
        </div>
        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={handleDownloadSwissGuide}
            className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[42px] cursor-pointer ${
              swissPdfSaved
                ? 'bg-[#3B7A5E] text-white'
                : 'bg-[#C96A3B] hover:bg-[#B2592E] text-white'
            }`}
          >
            {swissPdfSaved ? (
              <>
                <Check className="w-4 h-4" />
                Swiss Guide PDF Saved
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                Swiss Format &amp; Points Guide PDF
              </>
            )}
          </button>
          <a
            href="/assets/aistudio/7PD_Carnival_2026_Basketball_Shooting_Challenge_535bb325.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-[#DFDDD4] hover:bg-[#F2F0EA] text-[#26303D] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[42px]"
          >
            <FileText className="w-4 h-4 text-[#2D4561]" />
            Official Rules PDF
            <ExternalLink className="w-3.5 h-3.5 text-[#7A8694]" />
          </a>
          <a
            href="/assets/aistudio/basketball_shooting_challenge_scoresheet_7d66a34c.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#2D4561] hover:bg-[#22364D] text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[42px]"
          >
            <FileText className="w-4 h-4" />
            Blank Scoresheet PDF
            <ExternalLink className="w-3.5 h-3.5 opacity-75" />
          </a>
        </div>
      </div>

      {/* Featured Beginner's Swiss Format, Points & Standings Handbook Section */}
      <section className="bg-white border border-[#E5E2D9] rounded-xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 bg-[#EDF3F9] border-b border-[#D5E2F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-white border border-[#D5E2F0] text-[#2D4561] flex items-center justify-center shrink-0 mt-0.5">
              <BookOpen className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-[#22364D] leading-snug">
                Beginner&apos;s Guide: Swiss Format, Match Points, Standings &amp; Leaders
              </h2>
              <p className="text-xs text-[#4B5868] mt-0.5">
                Written in plain English with worked examples so first-time players, parents, and spectators can follow every round easily.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDownloadSwissGuide}
            className={`inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
              swissPdfSaved
                ? 'bg-[#3B7A5E] text-white'
                : 'bg-[#2D4561] hover:bg-[#22364D] text-white'
            }`}
          >
            {swissPdfSaved ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Downloaded PDF
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5 text-[#F6C4A6]" />
                Download 3-Page Handbook PDF
              </>
            )}
          </button>
        </div>

        <div className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Column 1: Swiss Format Explained Simply */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-[#22364D]">
              <Shuffle className="w-4 h-4 text-[#C96A3B] shrink-0" />
              How Swiss Pairing Works
            </div>
            <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed list-disc pl-4">
              <li>
                <strong>No Early Elimination:</strong> Every team plays all scheduled rounds (Men&apos;s, Women&apos;s &amp; Kid&apos;s: 3 rounds each).
              </li>
              <li>
                <strong>Round 1 Random Draw:</strong> Teams are randomly jumbled and paired — no alphabetical or wing-based seeding.
              </li>
              <li>
                <strong>Round 2+ Same Points:</strong> Teams with equal points are grouped together and randomly paired, with <strong>no rematches</strong>.
              </li>
              <li>
                <strong>Odd Teams &amp; No-Shows:</strong> Official Bye or opponent Walkover awards <strong>+2 pts</strong> so the schedule keeps moving.
              </li>
            </ul>
          </div>

          {/* Column 2: Match & Tournament Points */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-[#22364D]">
              <Trophy className="w-4 h-4 text-[#C96A3B] shrink-0" />
              Points &amp; Tie-Breaker Ladder
            </div>
            <ul className="space-y-1.5 text-xs text-[#3C4B5C] leading-relaxed list-disc pl-4">
              <li>
                <strong>Tournament Points:</strong> Win / Bye / Walkover = <strong>2 pts</strong> · Loss = <strong>0 pts</strong>.
              </li>
              <li>
                <strong>Match Max Score:</strong> Men&apos;s/Women&apos;s = <strong>85 pts max</strong> (17 pts/shooter). Kid&apos;s = <strong>75 pts max</strong> (15 pts/shooter, 2 extra 2-pointers instead of 3-pointers).
              </li>
              <li>
                <strong>Buchholz (BH):</strong> Sum of your opponents&apos; points — rewards beating tougher teams when points are tied.
              </li>
              <li>
                <strong>Exact Rank Order:</strong> Match Winning Points (PTS) → Point Difference (Diff) → Accuracy %.
              </li>
            </ul>
          </div>

          {/* Column 3: Player Leaderboard & Awards */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-[#22364D]">
              <Award className="w-4 h-4 text-[#C96A3B] shrink-0" />
              Leaderboard &amp; MVP Awards
            </div>
            <ul className="space-y-1.5 text-xs text-[#3C4B5C] leading-relaxed list-disc pl-4">
              <li>
                <strong>Golden Arm:</strong> Highest total individual shooting points across all matches.
              </li>
              <li>
                <strong>3-Point Leader (2-Point Leader in Kid&apos;s):</strong> Most 3-pointers made outside the arc (or most 2-pointers in Kid&apos;s, where 3-pointers are replaced with 2-pointers).
              </li>
              <li>
                <strong>Sharpshooter:</strong> Best shooting Accuracy % (minimum 5 attempts).
              </li>
              <li>
                <strong>Best Team Half:</strong> Highest single-half team score out of 85 points (75 pts in Kid&apos;s).
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Official Walkthrough Video */}
      <section className="bg-white border border-[#E5E2D9] rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[#FAF9F5] border-b border-[#E5E2D9] flex flex-wrap items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <PlayCircle className="w-5 h-5 text-[#C96A3B] shrink-0" />
            <h2 className="text-lg sm:text-xl font-bold text-[#22364D] leading-snug">
              Official Video Walkthrough: Mastering the Basketball Shooting Challenge
            </h2>
          </div>
          <span className="text-xs text-[#64707E] whitespace-nowrap">5:02 Simulated Match Guide</span>
        </div>
        <div className="bg-slate-950 relative">
          {videoError ? (
            <div className="py-12 px-4 text-center text-slate-200 space-y-3">
              <p className="text-sm font-medium">
                The walkthrough video could not be buffered on this connection.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={handleReloadVideo}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#C96A3B] hover:bg-[#B2592E] text-white text-xs font-semibold rounded-lg cursor-pointer min-h-[40px]"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  Reload Video
                </button>
                <a
                  href={WALKTHROUGH_VIDEO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-lg min-h-[40px]"
                >
                  Open Video File
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ) : (
            <video
              key={videoReloadKey}
              controls
              playsInline
              preload="metadata"
              onError={() => setVideoError(true)}
              className="w-full aspect-video max-h-[520px] mx-auto bg-black"
            >
              <source src={WALKTHROUGH_VIDEO_URL} type="video/mp4" />
              Your browser does not support HTML5 video playback.
            </video>
          )}
        </div>
      </section>

      {/* Interactive Court Diagram */}
      <CourtZoneDiagram />

      {/* Complete 5-Section Official Rules */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E5E2D9] rounded-xl p-6 space-y-3">
          <h3 className="text-xl font-bold text-[#22364D]">1. Team Formation &amp; Pairing</h3>
          <ul className="space-y-2.5 text-sm text-[#4B5868] leading-relaxed list-disc pl-5">
            <li>
              Each player pairs up with one teammate (amongst the playing 5) to assist in feeding (passing) the ball from outside the court boundary under the board, like an out-of-bounds pass.
            </li>
            <li>
              <strong className="text-[#26303D]">One-Time Pairing Constraint:</strong> A player can team up with another teammate only ONCE during the entire event, ensuring everyone gets to both shoot and feed.
            </li>
            <li>
              <strong className="text-[#26303D]">Unique Feeder Constraint:</strong> No feeder can pass the ball to two or more players in the same match.
            </li>
          </ul>
        </div>

        <div className="bg-white border border-[#E5E2D9] rounded-xl p-6 space-y-3">
          <h3 className="text-xl font-bold text-[#22364D]">2. Gameplay, Quota &amp; Running Clock</h3>
          <ul className="space-y-2.5 text-sm text-[#4B5868] leading-relaxed list-disc pl-5">
            <li>Coin toss determines the first team to take the court.</li>
            <li>
              The receiving shooter may dribble to their chosen spot and shoot. The <strong className="text-[#26303D]">double dribble rule</strong> applies — violating it results in an automatic failed attempt.
            </li>
            <li>Each player has <strong className="text-[#26303D]">10 attempts</strong> to convert (50 team attempts total).</li>
            <li>
              Every team gets exactly <strong className="text-[#26303D]">5 minutes (running clock)</strong> for all 5 players to finish their shots, making 10 minutes total per match (2 halves of 5 minutes).
            </li>
            <li>
              <strong className="text-[#26303D]">Full Quota Requirement:</strong> Both teams must complete their <strong className="text-[#26303D]">50-shot or 5-minute time quota</strong> (whichever finishes first). This full-quota completion may not be required in knockout rounds at later stages.
            </li>
            <li>No extra shots may be taken if time remains after all 50 attempts are completed.</li>
          </ul>
        </div>

        <div className="bg-white border border-[#E5E2D9] rounded-xl p-6 space-y-3">
          <h3 className="text-xl font-bold text-[#22364D]">3. Scoring System &amp; Shot Distribution</h3>
          <ul className="space-y-2.5 text-sm text-[#4B5868] leading-relaxed list-disc pl-5">
            <li>
              <strong className="text-[#26303D]">Kid&apos;s Event (No 3-Pointers):</strong> For Kid&apos;s, we are not doing 3-pointers — instead each player receives <strong className="text-[#26303D]">2 additional 2-pointers</strong> (5 × 2-point shots total, max 15 pts/player &amp; 75 pts/team).
            </li>
            <li>
              <strong className="text-[#26303D]">3 Points (Men&apos;s &amp; Women&apos;s only):</strong> Shot made from outside the 3-point line (2 shots per player; max 17 pts/player &amp; 85 pts/team).
            </li>
            <li><strong className="text-[#26303D]">2 Points:</strong> Shot made inside the 3-point line but outside the green key (3 shots per player in Men&apos;s/Women&apos;s; 5 shots per player in Kid&apos;s).</li>
            <li><strong className="text-[#26303D]">1 Point (Green Key):</strong> Shot made from anywhere inside the green key (3 shots per player).</li>
            <li><strong className="text-[#26303D]">1 Point (Free Throws):</strong> Free throw line (2 shots per player).</li>
            <li>
              Shots can be taken in any sequence, but <strong className="text-[#26303D]">no two shots can be taken from the same physical position</strong>, except for the two Free Throws.
            </li>
          </ul>
        </div>

        <div className="bg-white border border-[#E5E2D9] rounded-xl p-6 space-y-3">
          <h3 className="text-xl font-bold text-[#22364D]">4. Feeder Loop, Tie-Break &amp; Rotation</h3>
          <ul className="space-y-2.5 text-sm text-[#4B5868] leading-relaxed list-disc pl-5">
            <li>
              <strong className="text-[#26303D]">Fixed Out-of-Bounds Feeder:</strong> Feeder stands at a fixed spot outside the baseline under the backboard and cannot step inside the court boundary.
            </li>
            <li>
              <strong className="text-[#26303D]">Shooter Rebounds:</strong> Shooter retrieves their own rebound after each attempt and passes it out-of-bounds to the feeder before setting up the next shot (no continuous self-rebounds).
            </li>
            <li>
              <strong className="text-[#26303D]">Sudden-Death Tie-Breaker:</strong> In case of a tie, each of the 5 players from both teams takes 1 additional shot. Highest combined total wins.
            </li>
            <li>
              <strong className="text-[#26303D]">Player Rotation:</strong> Extra squad players must be rotated in the next match so everyone gets an equal chance to play (captain decides rotation).
            </li>
          </ul>
        </div>

        <div className="md:col-span-2 bg-[#EDF3F9]/55 border border-[#D5E2F0] rounded-xl p-6 space-y-3">
          <h3 className="text-xl font-bold text-[#22364D]">5. Tournament Format, Swiss Rounds &amp; Official Conduct</h3>
          <ul className="space-y-2.5 text-sm text-[#4B5868] leading-relaxed list-disc pl-5">
            <li>
              <strong className="text-[#26303D]">Swiss Tournament Format:</strong> The entire tournament is planned and run using the <strong className="text-[#26303D]">Swiss format</strong>, pairing teams with similar standings each round without rematches.
            </li>
            <li>
              <strong className="text-[#26303D]">3 Rounds per Event:</strong> In the Swiss format, each event — <strong className="text-[#26303D]">Men&apos;s, Women&apos;s, and Kid&apos;s</strong> — plays <strong className="text-[#26303D]">3 rounds of fixtures</strong> to determine final standings and knockout qualification.
            </li>
            <li>
              <strong className="text-[#26303D]">50-Shot / 5-Minute Quota in Swiss vs Knockouts:</strong> Both teams must complete their full 50-shot or 5-minute time quota (whichever finishes first) during Swiss rounds so Points For, Point Differential, and Accuracy % tie-breakers remain fair. This may not be required in knockout rounds at later stages.
            </li>
            <li>
              <strong className="text-[#26303D]">Match Official Instructions:</strong> Everyone (players, captains, feeders, and spectators) must follow all instructions provided by the match officials (Umpire, Scoring Judge, and Timekeeper) at all times.
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
};
