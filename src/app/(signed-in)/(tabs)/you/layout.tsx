// The You pages read best at a comfortable width on tablets and computers.
export default function YouLayout({ children }: { children: React.ReactNode }) {
  return <div className="md:mx-auto md:max-w-[680px]">{children}</div>;
}
