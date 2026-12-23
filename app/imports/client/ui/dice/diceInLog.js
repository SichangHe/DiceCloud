/**
 * The dice a log entry reports, e.g. `1d20 [ 15, ~~3~~ ] + 5` is a d20 that
 * landed on 15 and one on 3 that does not count.
 */
export default function diceInLog(content = []) {
  const dice = [];
  content.filter(line => !line.silenced).forEach(line => {
    for (const [, size, values] of String(line.value || '').matchAll(/d(\d+) \[([^\]]*)\]/g)) {
      values.split(',').forEach(text => {
        const value = parseInt(text.replace(/[^\d-]/g, ''));
        if (Number.isFinite(value)) dice.push({ size: Number(size), value, dropped: text.includes('~~') });
      });
    }
  });
  return dice;
}
