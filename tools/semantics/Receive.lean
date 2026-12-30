-- Direct worker, one request. The clock is elapsed monotonic time in ns.
-- Input lists model whole IoChild reads, not the OS buffers behind them.
import Std
namespace Receive

def printable (b : Nat) : Prop := 32 ≤ b ∧ b ≤ 126
def clean (xs : List Nat) : Prop := ∀ b ∈ xs, printable b
def valid (xs : List Nat) : Prop :=
  ∃ body, clean body ∧ xs = body ++ [10] ∧ xs.length ≤ 65536

inductive Phase where
  | waiting (body : List Nat)
  | line (bytes : List Nat) (elapsed : Nat)
  | retired

inductive Event where
  | error
  | read (before after : Nat) (bytes : List Nat)

-- A prefix without LF stays pending only if another byte fits.
def step (p : Phase) (e : Event) : Phase :=
  match p, e with
  | .waiting xs, .read start stop ys =>
    if start ≥ 5000000000 ∨ stop ≥ 5000000000 ∨ xs.length ≥ 65536 ∨
       ys.length = 0 ∨ ys.length > 65536 - xs.length then .retired
    else if ys.all (fun b => decide (32 ≤ b ∧ b ≤ 126)) then
      if (xs ++ ys).length < 65536 then .waiting (xs ++ ys) else .retired
    else if ys.getLast? = some 10 ∧ ys.dropLast.all (fun b => decide (32 ≤ b ∧ b ≤ 126)) then
      .line (xs ++ ys) stop
    else .retired
  | .line xs t, _ => .line xs t
  | _, _ => .retired

def safe : Phase → Prop
  | .waiting xs => clean xs ∧ xs.length < 65536
  | .line xs t => valid xs ∧ t < 5000000000
  | .retired => True

theorem cleanAll (xs : List Nat)
    (h : xs.all (fun b => decide (32 ≤ b ∧ b ≤ 126)) = true) : clean xs := by
  simpa [List.all_eq_true, clean, printable] using h

theorem joinClean {xs ys : List Nat} (a : clean xs) (b : clean ys) : clean (xs ++ ys) := by
  intro x hx
  exact (List.mem_append.mp hx).elim (a x) (b x)

theorem preserve (p : Phase) (e : Event) (h : safe p) : safe (step p e) := by
  cases p with
  | retired => cases e <;> trivial
  | line => cases e <;> exact h
  | waiting xs =>
    cases e with
    | error => trivial
    | read start stop ys =>
      change clean xs ∧ xs.length < 65536 at h
      simp only [step]
      split
      · trivial
      next bounds =>
        split
        next body =>
          split
          next fits => exact ⟨joinClean h.1 (cleanAll ys body), fits⟩
          · trivial
        next =>
          split
          next term =>
            obtain ⟨zs,eq⟩ := List.getLast?_eq_some_iff.mp term.1
            refine ⟨⟨xs ++ ys.dropLast, joinClean h.1 (cleanAll _ term.2), ?_, ?_⟩, ?_⟩
            · rw [List.append_assoc]
              simp [eq]
            · rw [List.length_append]; omega
            · omega
          · trivial

theorem arbitraryReads (events : List Event) (p : Phase) (h : safe p) :
    safe (events.foldl step p) := by
  induction events generalizing p with
  | nil => exact h
  | cons e es ih => exact ih _ (preserve p e h)

theorem terminalError (events : List Event) :
    events.foldl step .retired = .retired := by
  induction events with
  | nil => rfl
  | cons e es ih => cases e <;> exact ih

theorem overflowOrLate (xs ys : List Nat) (start stop : Nat)
    (h : xs.length + ys.length > 65536 ∨ start ≥ 5000000000 ∨ stop ≥ 5000000000) :
    step (.waiting xs) (.read start stop ys) = .retired := by
  simp only [step]
  split
  · rfl
  · omega

theorem embeddedLF (xs a b : List Nat) (start stop : Nat) (last : Nat) :
    step (.waiting xs) (.read start stop ((a ++ [10] ++ b) ++ [last])) = .retired := by
  have bad : ¬ printable 10 := by simp [printable]
  simp only [step]
  split
  · rfl
  split
  next h => exact (bad (cleanAll _ h 10 (by simp))).elim
  next =>
    split
    next h =>
      have c := cleanAll _ h.2
      rw [List.dropLast_concat] at c
      exact (bad (c 10 (by simp))).elim
    · rfl

-- Verify is an arbitrary partial function of the current tape and line.
-- No assumption about its soundness is needed for rejection atomicity.
structure Tape where
  checkpoint : List Nat
  cache : List (List Nat × List Nat)

def finish (verify : Tape → List Nat → Option Tape) (t : Tape) (p : Phase) : Bool × Tape :=
  match p with
  | .line xs _ => match verify t xs with
    | some next => (true, next)
    | none => (false, t)
  | _ => (false, t)

theorem rejectUnchanged (v t p) (h : (finish v t p).1 = false) :
    (finish v t p).2 = t := by
  cases p <;> simp [finish] at *
  split at h <;> simp_all

theorem accepted (events : List Event) (v t) (h : (finish v t (events.foldl step (.waiting []))).1 = true) :
    ∃ xs stop, valid xs ∧ stop < 5000000000 ∧ v t xs = some (finish v t (events.foldl step (.waiting []))).2 := by
  have ok := arbitraryReads events (.waiting []) (by simp [safe,clean])
  cases hp : events.foldl step (.waiting []) with
  | waiting => simp [hp,finish] at h
  | retired => simp [hp,finish] at h
  | line xs stop =>
    rw [hp] at h ok
    refine ⟨xs,stop,ok.1,ok.2,?_⟩
    cases hv : v t xs <;> simp [finish,hv] at *
end Receive
