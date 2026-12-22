import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Link,
  Section,
  Tailwind,
  Text,
} from "@react-email/components";

type InvitationEmailProps = {
  groupName: string;
  inviterName: string;
  url: string;
};

const InvitationEmail = ({
  groupName,
  inviterName,
  url,
}: InvitationEmailProps) => (
  <Html>
    <Head />
    <Tailwind>
      <Body className="bg-white my-auto mx-auto font-sans px-2">
        <Container className="border border-solid border-[#eaeaea] rounded my-[40px] mx-auto p-[20px] max-w-[465px]">
          <Heading className="text-black text-[24px] font-normal text-center p-0 my-[30px] mx-0">
            Join <strong>{groupName}</strong> on <strong>Issue Tracker</strong>
          </Heading>
          <Text className="text-black text-[14px] leading-[24px]">
            <strong>{inviterName}</strong> invited you to join{" "}
            <strong>{groupName}</strong>. The invite works for 7 days.
          </Text>
          <Section className="text-center mt-[32px] mb-[32px]">
            <Button
              className="bg-[#ffb300] rounded text-black text-[14px] font-semibold no-underline text-center px-5 py-3"
              href={url}
            >
              View invitation
            </Button>
          </Section>
          <Text className="text-black text-[14px] leading-[24px]">
            Or copy and paste this link into your browser:{" "}
            <Link href={url} className="text-blue-600 no-underline">
              {url}
            </Link>
          </Text>
        </Container>
      </Body>
    </Tailwind>
  </Html>
);

InvitationEmail.PreviewProps = {
  groupName: "Mobile App",
  inviterName: "Lan Tran",
  url: "http://localhost:3000/invite/preview",
} satisfies InvitationEmailProps;

export default InvitationEmail;
