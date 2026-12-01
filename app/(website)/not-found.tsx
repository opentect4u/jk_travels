import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";

export default function NotFound() {
  return (
    <Container className="py-32 text-center">
      <h1 className="text-5xl font-extrabold text-navy">404</h1>
      <p className="mt-3 text-muted">The page you are looking for does not exist.</p>
      <Button href="/" className="mt-6">
        Back to home
      </Button>
    </Container>
  );
}
