// How many SMS a message takes. Plain letters: 160 in one, 153 each when longer. With an emoji or a letter
// outside the SMS alphabet: 70, or 67 each.
const PLAIN = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[\]~|€]*$/;

export function smsParts(text: string): { parts: number; left: number } {
  const plain = PLAIN.test(text);
  const length = plain ? text.length + (text.match(/[\^{}\\[\]~|€]/g)?.length ?? 0) : text.length;
  const [one, many] = plain ? [160, 153] : [70, 67];
  const parts = length <= one ? 1 : Math.ceil(length / many);
  return { parts, left: parts === 1 ? one - length : parts * many - length };
}
