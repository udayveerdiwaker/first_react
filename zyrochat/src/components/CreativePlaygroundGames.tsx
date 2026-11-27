import { useState, useEffect, useRef, useCallback } from "react";
import {
  Sparkles,
  Palette,
  Zap,
  Star,
  Compass,
  Flame,
  RotateCcw,
  Trophy,
  Grid3X3,
  Brain,
  Puzzle,
  CheckCircle2,
  XCircle,
} from "lucide-react";

export type MiniGameId = "memory" | "tictactoe" | "puzzle";

interface CreativePlaygroundGamesProps {
  activeGame: MiniGameId;
  onSelectGame: (game: MiniGameId) => void;
  onMinimize?: () => void;
}

/* ============================================================================
 * GAME 1: MEMORY MATCH (12 cards / 6 pairs)
 * ==========================================================================*/
const MEMORY_ICONS = [
  { id: "sparkles", Icon: Sparkles, color: "text-purple-400" },
  { id: "palette", Icon: Palette, color: "text-cyan-400" },
  { id: "zap", Icon: Zap, color: "text-amber-400" },
  { id: "star", Icon: Star, color: "text-emerald-400" },
  { id: "compass", Icon: Compass, color: "text-sky-400" },
  { id: "flame", Icon: Flame, color: "text-rose-400" },
];

interface MemoryCard {
  uid: number;
  pairId: string;
  flipped: boolean;
  matched: boolean;
}

function createShuffledDeck(): MemoryCard[] {
  const doubled = [...MEMORY_ICONS, ...MEMORY_ICONS].map((item, index) => ({
    uid: index,
    pairId: item.id,
    flipped: false,
    matched: false,
  }));
  for (let i = doubled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [doubled[i], doubled[j]] = [doubled[j], doubled[i]];
  }
  return doubled;
}

function MemoryMatchGame() {
  const [cards, setCards] = useState<MemoryCard[]>(() => createShuffledDeck());
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [score, setScore] = useState(0);
  const [locked, setLocked] = useState(false);
  const flipTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (flipTimerRef.current !== null) {
        window.clearTimeout(flipTimerRef.current);
      }
    };
  }, []);

  const matchedCount = cards.filter((c) => c.matched).length;
  const isWon = matchedCount === cards.length;

  const handleRestart = () => {
    if (flipTimerRef.current !== null) {
      window.clearTimeout(flipTimerRef.current);
      flipTimerRef.current = null;
    }
    setCards(createShuffledDeck());
    setSelectedIndices([]);
    setMoves(0);
    setScore(0);
    setLocked(false);
  };

  const handleCardClick = (index: number) => {
    if (locked) return;
    const target = cards[index];
    if (!target || target.flipped || target.matched) return;

    const updated = cards.map((c, i) => (i === index ? { ...c, flipped: true } : c));
    setCards(updated);

    const nextSelected = [...selectedIndices, index];
    setSelectedIndices(nextSelected);

    if (nextSelected.length === 2) {
      const [firstIdx, secondIdx] = nextSelected;
      setMoves((m) => m + 1);

      if (updated[firstIdx].pairId === updated[secondIdx].pairId) {
        setCards((prev) =>
          prev.map((c, i) =>
            i === firstIdx || i === secondIdx ? { ...c, matched: true } : c
          )
        );
        setScore((s) => s + 10);
        setSelectedIndices([]);
      } else {
        setLocked(true);
        flipTimerRef.current = window.setTimeout(() => {
          setCards((prev) =>
            prev.map((c, i) =>
              i === firstIdx || i === secondIdx ? { ...c, flipped: false } : c
            )
          );
          setSelectedIndices([]);
          setLocked(false);
          flipTimerRef.current = null;
        }, 650);
      }
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
        <div className="flex items-center gap-3">
          <span>
            Moves: <strong className="font-semibold text-slate-900 dark:text-white">{moves}</strong>
          </span>
          <span>
            Score: <strong className="font-semibold text-cyan-600 dark:text-cyan-400">{score}</strong>
          </span>
        </div>
        <button
          type="button"
          onClick={handleRestart}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 px-2 py-1 text-[10px] font-medium text-slate-700 dark:text-slate-200 transition cursor-pointer"
        >
          <RotateCcw size={11} />
          Restart
        </button>
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {cards.map((card, idx) => {
          const iconMeta = MEMORY_ICONS.find((m) => m.id === card.pairId);
          const IconComponent = iconMeta?.Icon || Sparkles;
          const isRevealed = card.flipped || card.matched;

          return (
            <button
              key={card.uid}
              type="button"
              onClick={() => handleCardClick(idx)}
              disabled={isRevealed || locked}
              aria-label={isRevealed ? `Card ${card.pairId}` : `Hidden card ${idx + 1}`}
              className={`h-11 sm:h-12 rounded-xl border transition-all duration-200 flex items-center justify-center cursor-pointer select-none focus:outline-none focus:ring-2 focus:ring-cyan-500/50 ${
                card.matched
                  ? "border-emerald-500/40 bg-emerald-500/10 scale-[0.98]"
                  : isRevealed
                  ? "border-purple-500/40 bg-purple-500/10 dark:bg-purple-500/15"
                  : "border-slate-200/80 dark:border-white/10 bg-slate-100/80 dark:bg-white/[0.04] hover:border-cyan-500/40 hover:bg-cyan-500/5 active:scale-95"
              }`}
            >
              {isRevealed ? (
                <IconComponent
                  size={17}
                  className={`${iconMeta?.color || "text-purple-400"} transition-transform duration-200 scale-100`}
                />
              ) : (
                <span className="h-2 w-2 rounded-full bg-slate-300 dark:bg-slate-600/80" />
              )}
            </button>
          );
        })}
      </div>

      {isWon && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
          <span className="inline-flex items-center gap-1.5">
            <Trophy size={13} />
            Matched all pairs in {moves} moves!
          </span>
          <button
            type="button"
            onClick={handleRestart}
            className="underline hover:no-underline cursor-pointer"
          >
            Play again
          </button>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * GAME 2: TIC-TAC-TOE (Player X vs Zyro AI O)
 * ==========================================================================*/
type CellValue = "X" | "O" | null;

const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

function checkWinner(board: CellValue[]): { winner: "X" | "O" | "draw" | null; line: number[] | null } {
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line };
    }
  }
  if (board.every((cell) => cell !== null)) {
    return { winner: "draw", line: null };
  }
  return { winner: null, line: null };
}

function chooseAiMove(board: CellValue[]): number {
  const emptyIndices = board
    .map((v, i) => (v === null ? i : -1))
    .filter((i) => i !== -1);
  if (emptyIndices.length === 0) return -1;

  // 1. Win if possible
  for (const idx of emptyIndices) {
    const copy = [...board];
    copy[idx] = "O";
    if (checkWinner(copy).winner === "O") return idx;
  }
  // 2. Block player X win
  for (const idx of emptyIndices) {
    const copy = [...board];
    copy[idx] = "X";
    if (checkWinner(copy).winner === "X") return idx;
  }
  // 3. Center
  if (board[4] === null) return 4;
  // 4. Corners
  const corners = [0, 2, 6, 8].filter((i) => board[i] === null);
  if (corners.length > 0) return corners[Math.floor(Math.random() * corners.length)];
  // 5. Fallback
  return emptyIndices[Math.floor(Math.random() * emptyIndices.length)];
}

function TicTacToeGame() {
  const [board, setBoard] = useState<CellValue[]>(Array(9).fill(null));
  const [isAiThinking, setIsAiThinking] = useState(false);
  const [stats, setStats] = useState({ wins: 0, losses: 0, draws: 0 });
  const aiTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (aiTimerRef.current !== null) {
        window.clearTimeout(aiTimerRef.current);
      }
    };
  }, []);

  const { winner, line: winningLine } = checkWinner(board);

  const handleRestart = () => {
    if (aiTimerRef.current !== null) {
      window.clearTimeout(aiTimerRef.current);
      aiTimerRef.current = null;
    }
    setBoard(Array(9).fill(null));
    setIsAiThinking(false);
  };

  const handleCellClick = (idx: number) => {
    if (board[idx] !== null || winner !== null || isAiThinking) return;

    const afterPlayer = [...board];
    afterPlayer[idx] = "X";
    setBoard(afterPlayer);

    const playerResult = checkWinner(afterPlayer);
    if (playerResult.winner === "X") {
      setStats((s) => ({ ...s, wins: s.wins + 1 }));
      return;
    }
    if (playerResult.winner === "draw") {
      setStats((s) => ({ ...s, draws: s.draws + 1 }));
      return;
    }

    setIsAiThinking(true);
    aiTimerRef.current = window.setTimeout(() => {
      const aiIdx = chooseAiMove(afterPlayer);
      if (aiIdx !== -1) {
        const afterAi = [...afterPlayer];
        afterAi[aiIdx] = "O";
        setBoard(afterAi);
        const aiResult = checkWinner(afterAi);
        if (aiResult.winner === "O") {
          setStats((s) => ({ ...s, losses: s.losses + 1 }));
        } else if (aiResult.winner === "draw") {
          setStats((s) => ({ ...s, draws: s.draws + 1 }));
        }
      }
      setIsAiThinking(false);
      aiTimerRef.current = null;
    }, 300);
  };

  const statusText =
    winner === "X"
      ? "You win!"
      : winner === "O"
      ? "Zyro AI wins!"
      : winner === "draw"
      ? "Draw!"
      : isAiThinking
      ? "Zyro AI thinking..."
      : "Your turn (X)";

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
        <span
          className={`font-medium ${
            winner === "X"
              ? "text-emerald-600 dark:text-emerald-400"
              : winner === "O"
              ? "text-purple-600 dark:text-purple-400"
              : "text-slate-700 dark:text-slate-200"
          }`}
        >
          {statusText}
        </span>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-slate-400 font-mono">
            {stats.wins}W-{stats.losses}L-{stats.draws}D
          </span>
          <button
            type="button"
            onClick={handleRestart}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 px-2 py-1 text-[10px] font-medium text-slate-700 dark:text-slate-200 transition cursor-pointer"
          >
            <RotateCcw size={11} />
            Restart
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1.5 max-w-[186px]">
        {board.map((cell, idx) => {
          const isWinCell = winningLine?.includes(idx);
          return (
            <button
              key={idx}
              type="button"
              onClick={() => handleCellClick(idx)}
              disabled={cell !== null || winner !== null || isAiThinking}
              aria-label={`Square ${idx + 1}${cell ? `: ${cell}` : ""}`}
              className={`h-12 w-full rounded-xl border text-base font-bold transition-all cursor-pointer select-none focus:outline-none focus:ring-2 focus:ring-cyan-500/50 ${
                isWinCell
                  ? "border-emerald-500/50 bg-emerald-500/15"
                  : "border-slate-200/80 dark:border-white/10 bg-slate-100/80 dark:bg-white/[0.04] hover:border-cyan-500/40"
              } ${
                cell === "X"
                  ? "text-cyan-600 dark:text-cyan-400"
                  : cell === "O"
                  ? "text-purple-600 dark:text-purple-400"
                  : ""
              }`}
            >
              {cell}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
 * GAME 3: QUICK PUZZLE (Visual Pattern & Sequence Challenges)
 * ==========================================================================*/
interface VisualPuzzle {
  id: string;
  prompt: string;
  sequence: { label: string; bg: string }[];
  options: { label: string; bg: string }[];
  answerIndex: number;
  hint: string;
}

const PUZZLE_BANK: VisualPuzzle[] = [
  {
    id: "color-cycle",
    prompt: "Complete the visual pattern:",
    sequence: [
      { label: "●", bg: "bg-cyan-500/20 text-cyan-400 border-cyan-500/40" },
      { label: "▲", bg: "bg-purple-500/20 text-purple-400 border-purple-500/40" },
      { label: "●", bg: "bg-cyan-500/20 text-cyan-400 border-cyan-500/40" },
      { label: "▲", bg: "bg-purple-500/20 text-purple-400 border-purple-500/40" },
    ],
    options: [
      { label: "●", bg: "bg-cyan-500/20 text-cyan-400 border-cyan-500/40" },
      { label: "■", bg: "bg-amber-500/20 text-amber-400 border-amber-500/40" },
      { label: "▲", bg: "bg-purple-500/20 text-purple-400 border-purple-500/40" },
      { label: "◆", bg: "bg-emerald-500/20 text-emerald-400 border-emerald-500/40" },
    ],
    answerIndex: 0,
    hint: "Alternates cyan circle and purple triangle.",
  },
  {
    id: "step-count",
    prompt: "Which tile continues the sequence?",
    sequence: [
      { label: "2", bg: "bg-slate-500/15 text-slate-300 border-slate-500/30" },
      { label: "4", bg: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30" },
      { label: "8", bg: "bg-purple-500/15 text-purple-300 border-purple-500/30" },
      { label: "16", bg: "bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30" },
    ],
    options: [
      { label: "24", bg: "bg-slate-500/15 text-slate-300 border-slate-500/30" },
      { label: "32", bg: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
      { label: "20", bg: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
      { label: "36", bg: "bg-rose-500/15 text-rose-300 border-rose-500/30" },
    ],
    answerIndex: 1,
    hint: "Each number doubles (×2).",
  },
  {
    id: "shape-rotation",
    prompt: "Find the next direction arrow:",
    sequence: [
      { label: "↑", bg: "bg-cyan-500/15 text-cyan-400 border-cyan-500/30" },
      { label: "→", bg: "bg-cyan-500/15 text-cyan-400 border-cyan-500/30" },
      { label: "↓", bg: "bg-cyan-500/15 text-cyan-400 border-cyan-500/30" },
    ],
    options: [
      { label: "↑", bg: "bg-purple-500/15 text-purple-400 border-purple-500/30" },
      { label: "↘", bg: "bg-purple-500/15 text-purple-400 border-purple-500/30" },
      { label: "←", bg: "bg-purple-500/15 text-purple-400 border-purple-500/30" },
      { label: "↓", bg: "bg-purple-500/15 text-purple-400 border-purple-500/30" },
    ],
    answerIndex: 2,
    hint: "Rotates 90° clockwise each step.",
  },
  {
    id: "odd-one-out",
    prompt: "Which tile completes the RGB + Cyan palette?",
    sequence: [
      { label: "R", bg: "bg-rose-500/20 text-rose-400 border-rose-500/40" },
      { label: "G", bg: "bg-emerald-500/20 text-emerald-400 border-emerald-500/40" },
      { label: "B", bg: "bg-blue-500/20 text-blue-400 border-blue-500/40" },
    ],
    options: [
      { label: "C", bg: "bg-cyan-500/20 text-cyan-400 border-cyan-500/40" },
      { label: "X", bg: "bg-slate-500/20 text-slate-400 border-slate-500/40" },
      { label: "Z", bg: "bg-purple-500/20 text-purple-400 border-purple-500/40" },
      { label: "K", bg: "bg-amber-500/20 text-amber-400 border-amber-500/40" },
    ],
    answerIndex: 0,
    hint: "C stands for Cyan.",
  },
  {
    id: "pixel-sides",
    prompt: "Follow the polygon sides (3, 4, 5, ...):",
    sequence: [
      { label: "△", bg: "bg-amber-500/15 text-amber-400 border-amber-500/30" },
      { label: "□", bg: "bg-cyan-500/15 text-cyan-400 border-cyan-500/30" },
      { label: "⬠", bg: "bg-purple-500/15 text-purple-400 border-purple-500/30" },
    ],
    options: [
      { label: "○", bg: "bg-slate-500/15 text-slate-300 border-slate-500/30" },
      { label: "⬡", bg: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30" },
      { label: "△", bg: "bg-amber-500/15 text-amber-400 border-amber-500/30" },
      { label: "✕", bg: "bg-rose-500/15 text-rose-400 border-rose-500/30" },
    ],
    answerIndex: 1,
    hint: "A hexagon (6 sides) comes after a pentagon (5 sides).",
  },
  {
    id: "aspect-match",
    prompt: "Fibonacci sequence: 1, 1, 2, 3, 5, ...",
    sequence: [
      { label: "2", bg: "bg-purple-500/15 text-purple-300 border-purple-500/30" },
      { label: "3", bg: "bg-purple-500/15 text-purple-300 border-purple-500/30" },
      { label: "5", bg: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30" },
    ],
    options: [
      { label: "7", bg: "bg-slate-500/15 text-slate-300 border-slate-500/30" },
      { label: "8", bg: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
      { label: "9", bg: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
      { label: "10", bg: "bg-rose-500/15 text-rose-300 border-rose-500/30" },
    ],
    answerIndex: 1,
    hint: "3 + 5 = 8.",
  },
];

function QuickPuzzleGame() {
  const [puzzleIdx, setPuzzleIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [score, setScore] = useState(0);

  const puzzle = PUZZLE_BANK[puzzleIdx];
  const isAnswered = selectedOption !== null;
  const isCorrect = selectedOption === puzzle.answerIndex;

  const handleSelectOption = (idx: number) => {
    if (isAnswered) return;
    setSelectedOption(idx);
    if (idx === puzzle.answerIndex) {
      setScore((s) => s + 1);
    }
  };

  const handleNextPuzzle = useCallback(() => {
    setPuzzleIdx((prev) => (prev + 1) % PUZZLE_BANK.length);
    setSelectedOption(null);
  }, []);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
        <span>
          Score: <strong className="font-semibold text-cyan-600 dark:text-cyan-400">{score}</strong>
        </span>
        <button
          type="button"
          onClick={handleNextPuzzle}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 px-2 py-1 text-[10px] font-medium text-slate-700 dark:text-slate-200 transition cursor-pointer"
        >
          <RotateCcw size={11} />
          New Puzzle
        </button>
      </div>

      <p className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
        {puzzle.prompt}
      </p>

      {/* Sequence Display */}
      <div className="flex items-center gap-1.5 flex-wrap">
        {puzzle.sequence.map((item, i) => (
          <div
            key={i}
            className={`h-9 w-9 rounded-lg border flex items-center justify-center text-sm font-bold ${item.bg}`}
          >
            {item.label}
          </div>
        ))}
        <div className="h-9 w-9 rounded-lg border border-dashed border-cyan-500/50 bg-cyan-500/5 flex items-center justify-center text-xs font-bold text-cyan-500">
          ?
        </div>
      </div>

      {/* Answer Options */}
      <div className="grid grid-cols-4 gap-1.5 pt-0.5">
        {puzzle.options.map((opt, idx) => {
          const isThisSelected = selectedOption === idx;
          const isThisAnswer = idx === puzzle.answerIndex;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => handleSelectOption(idx)}
              disabled={isAnswered}
              className={`h-10 rounded-xl border flex items-center justify-center text-sm font-bold transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-cyan-500/50 ${
                isAnswered
                  ? isThisAnswer
                    ? "border-emerald-500 bg-emerald-500/20 text-emerald-400"
                    : isThisSelected
                    ? "border-rose-500 bg-rose-500/20 text-rose-400"
                    : "border-slate-200/60 dark:border-white/10 opacity-50"
                  : `${opt.bg} hover:scale-[1.03] active:scale-95`
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {isAnswered && (
        <div
          className={`flex items-center justify-between rounded-xl border px-2.5 py-1.5 text-[11px] ${
            isCorrect
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {isCorrect ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
            {isCorrect ? "Correct!" : `Answer: ${puzzle.options[puzzle.answerIndex].label}`} — {puzzle.hint}
          </span>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * CREATIVE PLAYGROUND CONTAINER + GAME SWITCHER
 * ==========================================================================*/
const GAME_TABS: { id: MiniGameId; label: string; Icon: typeof Brain }[] = [
  { id: "memory", label: "Memory Match", Icon: Brain },
  { id: "tictactoe", label: "Tic-Tac-Toe", Icon: Grid3X3 },
  { id: "puzzle", label: "Quick Puzzle", Icon: Puzzle },
];

export default function CreativePlaygroundGames({
  activeGame,
  onSelectGame,
  onMinimize,
}: CreativePlaygroundGamesProps) {
  return (
    <div className="w-full rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white/90 dark:bg-[#101722]/95 p-3 shadow-sm space-y-2.5 transition-all">
      {/* Header & Switcher */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold tracking-tight text-slate-800 dark:text-slate-100">
          ZyroChat Creative Playground
        </span>
        {onMinimize && (
          <button
            type="button"
            onClick={onMinimize}
            className="text-[10px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white transition cursor-pointer"
          >
            Hide
          </button>
        )}
      </div>

      {/* Game Selector Tabs */}
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 dark:bg-white/[0.04] p-1">
        {GAME_TABS.map(({ id, label, Icon }) => {
          const active = activeGame === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectGame(id)}
              className={`flex items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-[10px] sm:text-[11px] font-medium transition cursor-pointer ${
                active
                  ? "bg-white dark:bg-[#1a2234] text-cyan-600 dark:text-cyan-400 shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <Icon size={12} className="shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      {/* Keep all 3 games mounted inside hidden containers so switching preserves progress */}
      <div className={activeGame === "memory" ? "block" : "hidden"}>
        <MemoryMatchGame />
      </div>
      <div className={activeGame === "tictactoe" ? "block" : "hidden"}>
        <TicTacToeGame />
      </div>
      <div className={activeGame === "puzzle" ? "block" : "hidden"}>
        <QuickPuzzleGame />
      </div>
    </div>
  );
}
