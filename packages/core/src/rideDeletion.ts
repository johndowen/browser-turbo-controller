export const deleteConfirmation = (
  rideName: string,
  when: string,
  signedIn: boolean,
): string => {
  const copies = signedIn
    ? "this device and your account on the server"
    : "this device, and from your account on the server the next time you sign in";
  return `Delete the Ride "${rideName}" from ${when}? It is removed from ${copies}. It cannot be recovered. A copy on intervals.icu stays there.`;
};

export const remainingCopiesNote = (intervalsConnected: boolean): string =>
  intervalsConnected
    ? "Deleted. A copy on intervals.icu, if there is one, is still there; delete it on intervals.icu."
    : "Deleted everywhere this app keeps it.";
