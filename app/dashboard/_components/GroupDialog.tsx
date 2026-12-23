"use client";
import { Button, Dialog, Flex, Text, TextField } from "@radix-ui/themes";
import React, { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { createGroupSchema } from "@/app/validationSchema";
import { zodResolver } from "@hookform/resolvers/zod";
import { ErrorMessage, Spinner } from "@/app/_components";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import axios from "axios";
import { useRouter } from "next/navigation";
const GroupDialog = () => {
  const [isCreating, setIsCreating] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<z.infer<typeof createGroupSchema>>({
    resolver: zodResolver(createGroupSchema),
    defaultValues: {
      groupName: "",
      color: "#ffb300",
    },
  });
  const router = useRouter();
  const onSubmit = handleSubmit(async (data) => {
    try {
      setIsCreating(true);
      setSubmitError("");
      await axios.post("/api/groups", data);
      router.refresh();
      setIsCreating(false);
      setIsOpen(false);
    } catch (error) {
      setIsCreating(false);
      setSubmitError(apiErrorMessage(error));
    }
  });
  return (
    <Dialog.Root
      open={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        reset();
        setSubmitError("");
      }}
    >
      <Dialog.Trigger>
        <Button>New group</Button>
      </Dialog.Trigger>
      <Dialog.Content maxWidth="450px">
        <Dialog.Title>New group</Dialog.Title>
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <ErrorMessage>{submitError}</ErrorMessage>
          <label>
            <Text as="div" weight={"bold"} size={"2"} mb={"2"}>
              Name
            </Text>
            <TextField.Root {...register("groupName")} />
          </label>
          <ErrorMessage>{errors.groupName?.message}</ErrorMessage>
          <label>
            <Text as="div" weight={"bold"} size={"2"} mb={"2"}>
              Color
            </Text>
            <input
              type="color"
              className="block h-8 w-full cursor-pointer rounded"
              {...register("color")}
            />
          </label>
          <Flex justify={"end"} gap={"2"} align={"center"}>
            <Dialog.Close>
              <Button color="gray" variant="soft" type="button">
                Cancel
              </Button>
            </Dialog.Close>

            <Button type="submit" disabled={isCreating}>
              Create
              {isCreating && <Spinner />}
            </Button>
          </Flex>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  );
};

export default GroupDialog;
