// Asked before a business is handed over to its owner: from then on it is theirs.
export const HAND_OVER_LABEL = "Hand it over for good";
/** How the owner gets the link to choose their password. The installer never sees it. */
export const linkNote = (sent: boolean, owner: string) =>
  sent ? `The link to choose their password was sent to ${owner}.` : `The link could not be sent to ${owner} by itself. HotspotPro will send it to them. For their safety it is not shown here.`;
export const handOverWarning = (business: string, owner: string) =>
  `Hand "${business}" over to ${owner} for good?\n\nIt becomes their business and you cannot take it back.\nYou can no longer open it or change anything in it.\nTo work on it again you send them a request, and they must give you the code they receive or press Confirm.\nThey get their own username and password, and only they can set where the money goes.`;
