export type IpInfo = { ip: string | null; country: string | null };

export async function fetchIpAndCountry(): Promise<IpInfo> {
  try {
    const r = await fetch('https://ipapi.co/json');
    if (r.ok) {
      const j = await r.json();
      return { ip: j.ip ?? null, country: j.country_name ?? null };
    }
  } catch {}
  try {
    const r2 = await fetch('https://ipwho.is/');
    if (r2.ok) {
      const j = await r2.json();
      return { ip: j.ip ?? null, country: j.country ?? null };
    }
  } catch {}
  return { ip: null, country: null };
}




