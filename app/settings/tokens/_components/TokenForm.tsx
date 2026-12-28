"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Button,
  Callout,
  Flex,
  Select,
  Text,
  TextField,
} from "@radix-ui/themes";
import axios from "axios";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import toast from "react-hot-toast";
import type { z } from "zod";
import { ErrorMessage, Spinner } from "@/app/_components";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import { createTokenSchema } from "@/app/validationSchema";
import {
  DEFAULT_TOKEN_LIFETIME_DAYS,
  TOKEN_LIFETIMES_DAYS,
} from "@/lib/apiTokensConstants";

type Values = z.input<typeof createTokenSchema>;

const TokenForm = () => {
  const router = useRouter();
  const id = useId();
  // The secret lives only here: a reload loses it for good.
  const [secret, setSecret] = useState("");
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(createTokenSchema),
    defaultValues: { name: "", expiresInDays: DEFAULT_TOKEN_LIFETIME_DAYS },
  });

  const onSubmit = handleSubmit(async (values) => {
    setSecret("");
    try {
      const { data } = await axios.post<{ secret: string }>(
        "/api/tokens",
        values
      );
      setSecret(data.secret);
      reset();
      router.refresh();
    } catch (error) {
      setError("name", { message: apiErrorMessage(error) });
    }
  });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(secret);
      toast.success("Token copied");
    } catch {
      toast.error("Could not copy. Select the text and copy it.");
    }
  };

  return (
    <div className="max-w-xl space-y-3 p-4">
      <form onSubmit={onSubmit} noValidate className="space-y-2">
        <Flex gap="2" wrap="wrap" align="end">
          <div className="min-w-0 basis-full sm:basis-0 sm:grow">
            <Text as="label" htmlFor={id} size="2">
              Name
            </Text>
            <TextField.Root
              id={id}
              autoComplete="off"
              placeholder="Laptop"
              aria-invalid={!!errors.name}
              aria-describedby={`${id}-error`}
              {...register("name")}
            />
          </div>
          <Controller
            control={control}
            name="expiresInDays"
            render={({ field }) => (
              <Select.Root
                value={String(field.value)}
                onValueChange={(value) => field.onChange(Number(value))}
              >
                <Select.Trigger aria-label="Lifetime" />
                <Select.Content>
                  {TOKEN_LIFETIMES_DAYS.map((days) => (
                    <Select.Item key={days} value={String(days)}>
                      {days} days
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select.Root>
            )}
          />
          <Button type="submit" disabled={isSubmitting}>
            Create token
            {isSubmitting && <Spinner />}
          </Button>
        </Flex>
        <div id={`${id}-error`} role="alert">
          <ErrorMessage>{errors.name?.message}</ErrorMessage>
        </div>
      </form>
      {secret && (
        <Callout.Root role="status">
          <Callout.Text>
            Copy it now. You won&apos;t see it again. Run <code>trk login</code>{" "}
            and paste it.
          </Callout.Text>
          <Flex gap="2">
            <TextField.Root
              aria-label="New token"
              readOnly
              value={secret}
              className="min-w-0 flex-1"
              onFocus={(event) => event.target.select()}
            />
            <Button type="button" variant="soft" onClick={copy}>
              Copy token
            </Button>
          </Flex>
        </Callout.Root>
      )}
    </div>
  );
};

export default TokenForm;
