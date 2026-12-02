import { looksLikeHtml, sanitizeRichText } from "@/modules/badge-library/rich-text";

export function RichText({
  value,
  className,
}: {
  value: string | null | undefined;
  className?: string;
}) {
  if (!value?.trim()) return null;
  const classes = ["rich-text-rendered", className].filter(Boolean).join(" ");
  if (!looksLikeHtml(value)) {
    return <div className={`${classes} rich-text-plain`}>{value}</div>;
  }
  return <div className={classes} dangerouslySetInnerHTML={{ __html: sanitizeRichText(value) }} />;
}
