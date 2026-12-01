// An email address that wraps at a sensible point on a narrow screen: right after the @
// ("fe-new-owner-2717425623@" then "example.com"), never as "example" then ".com". The text reads
// and copies as the plain address; <wbr> adds no characters. The parent keeps
// overflow-wrap: anywhere, which then only breaks inside a part too long for a line of its own.
export function EmailText({ email }: { email: string }) {
  const at = email.lastIndexOf("@");
  if (at <= 0) return <>{email}</>;
  return (
    <>
      {email.slice(0, at + 1)}
      <wbr />
      {email.slice(at + 1)}
    </>
  );
}
