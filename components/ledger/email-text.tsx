// An email address that wraps at a sensible point on a narrow screen: right after the @
// ("fe-new-owner-2717425623@" then "example.com"), never as "example" then ".com". The text reads
// and copies as the plain address; <wbr> adds no characters. The parent keeps
// overflow-wrap: anywhere, which then only breaks inside a part too long for a line of its own.
export function EmailText({ email }: { email: string }) {
  const at = email.lastIndexOf("@");
  if (at <= 0) return <>{email}</>;
  const local = email.slice(0, at + 1);
  const domain = email.slice(at + 1);
  // A part short enough for any line also never breaks at its own hyphens ("fresh-" then "user").
  const part = (text: string) => (text.length <= 24 ? <span className="whitespace-nowrap">{text}</span> : text);
  return (
    <>
      {part(local)}
      <wbr />
      {part(domain)}
    </>
  );
}
