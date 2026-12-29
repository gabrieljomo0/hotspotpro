// Asked before a business is handed over to its owner: from then on it is theirs.
export const HAND_OVER_LABEL = "Hand it over for good";
export const handOverWarning = (business: string, owner: string) =>
  `Hand "${business}" over to ${owner} for good?\n\nIt becomes their business and you cannot take it back.\nYou can no longer open it or change anything in it.\nTo work on it again you send them a request, and they must give you the code they receive or press Confirm.\nYou get a link, a username and a default password to give them. They work until the owner changes the password.\nOnly the owner can set where the money goes.`;
