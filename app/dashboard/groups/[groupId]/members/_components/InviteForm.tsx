"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button, Callout, Flex, Text, TextField } from "@radix-ui/themes";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import toast from "react-hot-toast";
import type { z } from "zod";
import { ErrorMessage, Spinner } from "@/app/_components";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import { inviteMemberSchema } from "@/app/validationSchema";
import CopyLinkButton from "./CopyLinkButton";
import { sendInvite } from "./sendInvite";

const InviteForm = ({ groupId }: { groupId: number }) => {
  const router = useRouter();
  const id = useId();
  const [unsent, setUnsent] = useState<{ email: string; url: string }>();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof inviteMemberSchema>>({
    resolver: zodResolver(inviteMemberSchema),
    defaultValues: { email: "" },
  });

  const onSubmit = handleSubmit(async ({ email }) => {
    setUnsent(undefined);
    try {
      const { url, emailSent } = await sendInvite(groupId, email);
      if (emailSent) toast.success(`Invite sent to ${email}`);
      else setUnsent({ email, url });
      reset();
      router.refresh();
    } catch (error) {
      setError("email", { message: apiErrorMessage(error) });
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="max-w-xl space-y-2 p-4">
      <Text as="label" htmlFor={id} size="2">
        Email address
      </Text>
      <Flex gap="2">
        <TextField.Root
          id={id}
          type="email"
          autoComplete="off"
          className="min-w-0 flex-1"
          aria-invalid={!!errors.email}
          aria-describedby={`${id}-error`}
          {...register("email")}
        />
        <Button type="submit" disabled={isSubmitting}>
          Send invite
          {isSubmitting && <Spinner />}
        </Button>
      </Flex>
      <div id={`${id}-error`} role="alert">
        <ErrorMessage>{errors.email?.message}</ErrorMessage>
      </div>
      {unsent && (
        <Callout.Root color="orange" role="alert">
          <Callout.Text>
            The invite was created, but the email could not be sent. Share this
            link instead.
          </Callout.Text>
          <Flex align="center" gap="3" wrap="wrap">
            <Text size="2" className="min-w-0 break-all">
              {unsent.url}
            </Text>
            <CopyLinkButton {...unsent} />
          </Flex>
        </Callout.Root>
      )}
    </form>
  );
};

export default InviteForm;
