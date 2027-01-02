/** The approved FitGoal halter artwork, shared by every Hal entry point.
 * Compact marks use a face crop; larger introductions reveal the whole mascot.
 * Text beside the portrait already conveys its identity, so it is decorative.
 */
export default function HalPortrait({
  size = 39,
  full = false,
}: { size?: number; full?: boolean }) {
  return (
    <img
      src={full ? "/brand/hal-mascot.webp" : "/brand/hal-avatar.webp"}
      alt=""
      aria-hidden="true"
      width={full ? Math.round(size * 432 / 299) : size}
      height={size}
      className="block shrink-0 rounded-[25%] object-cover"
    />
  )
}
