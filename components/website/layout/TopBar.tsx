import { Container } from "@/components/ui/Container";
import { SocialIcon } from "@/components/ui/SocialIcon";
import { siteConfig } from "@/config/site";

export function TopBar() {
  const { phones, email, availability, social } = siteConfig;
  return (
    <div className="hidden bg-brand text-sm text-white md:block">
      <Container className="flex items-center justify-between py-2">
        <ul className="flex items-center gap-6">
          <li>{availability}</li>
          <li>
            {phones.map((p, i) => (
              <span key={p.tel}>
                {i > 0 && ", "}
                <a href={`tel:${p.tel}`} className="hover:underline">
                  {p.display}
                </a>
              </span>
            ))}
          </li>
          <li>
            <a href={`mailto:${email}`} className="hover:underline">
              {email}
            </a>
          </li>
        </ul>
        <ul className="flex items-center gap-4">
          {(Object.keys(social) as (keyof typeof social)[]).map((name) => (
            <li key={name}>
              <a href={social[name]} aria-label={name} target="_blank" rel="noreferrer" className="hover:opacity-75">
                <SocialIcon name={name} />
              </a>
            </li>
          ))}
        </ul>
      </Container>
    </div>
  );
}
