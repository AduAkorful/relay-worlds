/** Realm functions in the player's words, for sheets and the transaction chip. */
const labels: Record<string, string> = {
  CreateRun: "The invitation",
  AcceptRun: "Accepting the run",
  DismissInvite: "Dismissing the invitation",
  Solve: "The code",
  SetSwitches: "The switches",
  Hint: "A hint",
  Bank: "The bank",
  OpenVault: "Opening the vault",
  Enter: "Entering the guest room",
  Settle: "Recording the ending",
  Rekey: "A new key",
  SendKey: "Your partner's key",
};

export function actionLabel(func: string): string {
  return labels[func] ?? func;
}
