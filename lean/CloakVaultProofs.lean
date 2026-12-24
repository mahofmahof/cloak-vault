import Lean

namespace CloakVault

abbrev width : Nat := 18446744073709551616
abbrev modulus32 : Nat := 4294967296

def select {α : Type} (condition : Bool) (yes no : α) : α :=
  if condition then yes else no

def add64 (a b : Nat) : Nat := (a + b) % width

def sub64 (a b : Nat) : Nat := (a + width - b) % width

def amountSelected (balance amount : Nat) : Nat := select (decide (amount ≤ balance)) amount 0

structure Transfer where
  debited : Nat
  credited : Nat
  moved : Nat

def transfer (source destination amount : Nat) : Transfer :=
  let moved := amountSelected source amount
  ⟨sub64 source moved, add64 destination moved, moved⟩

-- Both old balances are read before either write, and the credit wins on aliasing.
abbrev Ledger := Nat → Option Nat

def balanceOf (ledger : Ledger) (account : Nat) : Nat := (ledger account).getD 0

def transferLedger (ledger : Ledger) (source destination amount : Nat) : Ledger × Nat :=
  let t := transfer (balanceOf ledger source) (balanceOf ledger destination) amount
  (fun account => if account = destination then some t.credited
                  else if account = source then some t.debited else ledger account, t.moved)

def selfBalance (balance amount : Nat) : Nat :=
  balanceOf (transferLedger (fun _ => some balance) 1 1 amount).1 1

theorem branchless_transfer_no_underflow (source amount : Nat) :
    amountSelected source amount ≤ source ∧
    (source < amount → amountSelected source amount = 0) := by
  unfold amountSelected select
  split <;> simp_all <;> omega

theorem branchless_transfer_conservation (source destination amount : Nat)
    (bounded : source + destination < width) :
    (transfer source destination amount).debited +
      (transfer source destination amount).credited = source + destination := by
  have hm := (branchless_transfer_no_underflow source amount).1
  unfold transfer sub64 add64
  change (source + width - amountSelected source amount) % width +
    (destination + amountSelected source amount) % width = _
  rw [show source + width - amountSelected source amount =
    (source - amountSelected source amount) + width by omega,
    Nat.add_mod_right, Nat.mod_eq_of_lt (show source - amountSelected source amount < width by omega),
    Nat.mod_eq_of_lt (show destination + amountSelected source amount < width by omega)]
  omega

-- The unconstrained idempotence claim is false in the live contract.
theorem branchless_transfer_self_write (balance amount : Nat) :
    selfBalance balance amount = add64 balance (amountSelected balance amount) ∧
    (balance < width → balance < amount → selfBalance balance amount = balance) ∧
    selfBalance 10 3 = 13 := by
  refine ⟨rfl, ?_, ?_⟩
  · intro hb ha
    change add64 balance (amountSelected balance amount) = balance
    unfold add64
    simp [(branchless_transfer_no_underflow balance amount).2 ha, Nat.mod_eq_of_lt hb]
  · change (10 + amountSelected 10 3) % width = 13
    rw [show amountSelected 10 3 = 3 by decide]
    exact Nat.mod_eq_of_lt (show 13 < width by decide)

structure Policy where
  remainingBudget : Nat
  totalSpent : Nat
  paymentCount : Nat
  active : Bool
  label : String

def savePolicy (previous : Option Policy) (cap : Nat) (label : String) : Policy :=
  ⟨cap, previous.elim 0 Policy.totalSpent, previous.elim 0 Policy.paymentCount, true, label⟩

def revokeAgent (p : Policy) : Policy := { p with active := false }

def actualPayment (remaining treasuryBalance amount : Nat) : Nat :=
  amountSelected treasuryBalance (amountSelected remaining amount)

def agentPayment (p : Policy) (treasuryBalance amount : Nat) : Policy :=
  let actual := actualPayment p.remainingBudget treasuryBalance amount
  { p with remainingBudget := sub64 p.remainingBudget actual,
           totalSpent := add64 p.totalSpent actual,
           paymentCount := p.paymentCount + 1 }

private theorem actual_le (remaining balance amount : Nat) :
    actualPayment remaining balance amount ≤ remaining := by
  change select (decide (amountSelected remaining amount ≤ balance))
    (amountSelected remaining amount) 0 ≤ remaining
  unfold select
  split
  · exact (branchless_transfer_no_underflow remaining amount).1
  · exact Nat.zero_le _

private theorem remaining_eq (p : Policy) (balance amount : Nat) (h : p.remainingBudget < width) :
    (agentPayment p balance amount).remainingBudget = p.remainingBudget - actualPayment p.remainingBudget balance amount := by
  have ha := actual_le p.remainingBudget balance amount
  unfold agentPayment sub64
  change (p.remainingBudget + width - actualPayment p.remainingBudget balance amount) % width = _
  rw [show p.remainingBudget + width - actualPayment p.remainingBudget balance amount =
    (p.remainingBudget - actualPayment p.remainingBudget balance amount) + width by omega,
    Nat.add_mod_right, Nat.mod_eq_of_lt (by omega)]

theorem agent_budget_monotonic (p : Policy) (balance amount : Nat) (h : p.remainingBudget < width) :
    (agentPayment p balance amount).remainingBudget ≤ p.remainingBudget := by
  rw [remaining_eq p balance amount h]
  omega

-- Trace relation for any finite sequence of payments between allocations.
inductive PaymentEpoch : Policy → Policy → Nat → Prop where
  | empty (p : Policy) : PaymentEpoch p p 0
  | step {p final : Policy} {spent : Nat} (balance amount : Nat)
      (tail : PaymentEpoch (agentPayment p balance amount) final spent) :
      PaymentEpoch p final (actualPayment p.remainingBudget balance amount + spent)

private theorem accumulate (r x next spent final : Nat)
    (hx : x ≤ r) (hn : next = r - x) (hs : spent + final = next) :
    x + spent + final = r := by omega

-- Cumulative actual payments since the last allocation, not lifetime totalSpent.
theorem agent_budget_non_exceedance {p final : Policy} {spent : Nat}
    (trace : PaymentEpoch p final spent) (h : p.remainingBudget < width) :
    spent + final.remainingBudget = p.remainingBudget := by
  induction trace with
  | empty => exact Nat.zero_add _
  | @step p final spent balance amount tail ih =>
    have hNext := Nat.lt_of_le_of_lt (agent_budget_monotonic p balance amount h) h
    exact accumulate p.remainingBudget (actualPayment p.remainingBudget balance amount)
      (agentPayment p balance amount).remainingBudget spent final.remainingBudget
      (actual_le p.remainingBudget balance amount) (remaining_eq p balance amount h) (ih hNext)

theorem agent_overbudget_silent_zero (remaining balance amount : Nat) (h : remaining < amount) :
    actualPayment remaining balance amount = 0 := by
  unfold actualPayment
  rw [(branchless_transfer_no_underflow remaining amount).2 h]
  simp [amountSelected, select]

structure Offer where
  maker : Nat
  assetSymbol : String
  size : Nat
  reserve : Nat
  settled : Bool
  lastBidder : Nat
  bidCount : Nat
  isOpen : Bool

def storeOffer (maker : Nat) (assetSymbol : String) (size reserve : Nat) : Offer :=
  ⟨maker, assetSymbol, size, reserve, false, 0, 0, true⟩

def closeOffer (o : Offer) (caller : Nat) : Option Offer :=
  if caller = o.maker then some { o with isOpen := false } else none

def didFill (o : Offer) (bid : Nat) : Bool := !o.settled && decide (o.reserve ≤ bid)
def payout (o : Offer) (bid : Nat) : Nat := select (didFill o bid) o.size 0

def bidState (o : Offer) (bid bidder : Nat) : Offer :=
  { o with settled := o.settled || didFill o bid, lastBidder := bidder, bidCount := o.bidCount + 1 }

theorem otc_reserve_price_soundness (o : Offer) (bid : Nat) :
    didFill o bid = true ↔ o.settled = false ∧ o.reserve ≤ bid := by
  simp [didFill]

theorem otc_single_settlement_idempotent (o : Offer) (bid bidder : Nat) (h : o.settled = true) :
    payout o bid = 0 ∧ (bidState o bid bidder).settled = true ∧
    (bidState o bid bidder).bidCount = o.bidCount + 1 := by
  simp [payout, didFill, select, bidState, h]

theorem otc_losing_bid_no_state_change (o : Offer) (bid seller buyer : Nat)
    (hs : seller < width) (hb : buyer < width) (h : bid < o.reserve) :
    transfer seller buyer (payout o bid) = ⟨seller, buyer, 0⟩ := by
  have hn : ¬ o.reserve ≤ bid := by omega
  simp [transfer, payout, didFill, select, hn, amountSelected, sub64, add64,
    Nat.add_mod_right, Nat.mod_eq_of_lt hs, Nat.mod_eq_of_lt hb]

-- Public guards gate entry independently of encrypted values; uint32 increments are checked.
def executePayment (p : Policy) (recipient balance amount : Nat) : Option Policy :=
  if recipient != 0 && p.active && decide (p.paymentCount + 1 < modulus32) then
    some (agentPayment p balance amount)
  else none

def evaluateBid (o : Offer) (bid bidder : Nat) : Option Offer :=
  if o.isOpen && decide (o.bidCount + 1 < modulus32) then some (bidState o bid bidder) else none

-- Settlement records didFill even if the token's second check selects zero.
def settleLedger (ledger : Ledger) (o : Offer) (bid bidder : Nat) : Option (Offer × Ledger × Nat) := do
  let next ← evaluateBid o bid bidder
  let (updated, actual) := transferLedger ledger o.maker bidder (payout o bid)
  pure (next, updated, actual)

#print axioms branchless_transfer_conservation
#print axioms branchless_transfer_no_underflow
#print axioms branchless_transfer_self_write
#print axioms agent_budget_non_exceedance
#print axioms agent_budget_monotonic
#print axioms agent_overbudget_silent_zero
#print axioms otc_single_settlement_idempotent
#print axioms otc_reserve_price_soundness
#print axioms otc_losing_bid_no_state_change

end CloakVault
