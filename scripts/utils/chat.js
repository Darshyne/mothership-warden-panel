export async function createActorChatMessage(actor, content, roll = null) {
  const data = {
    speaker: ChatMessage.getSpeaker({ actor }),
    content
  };

  if (roll) {
    await roll.toMessage({
      speaker: data.speaker,
      flavor: content
    });
    return;
  }

  await ChatMessage.create(data);
}
