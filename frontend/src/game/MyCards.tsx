import { useEffect, useState } from "react";
import { socket } from "../socket";
import { Card, ColoredCard } from "../typesClasses/Cards";
import type { ResponseEmit, ResponseMyHand } from "../typesClasses/Interfaces";
import ColorPicker from "./ColorPicker";
import type { Color } from "../typesClasses/Types";

function MyCards(props: {
  roomKey: string;
  myCards: Card[];
  setCards: React.Dispatch<React.SetStateAction<Card[]>>;
}) {
  const [showColorPicker, setShowColorPicker] = useState<boolean>(false);
  const [currentCard, setCurrentCard] = useState<Card | undefined>(undefined);
  const [currnetColor, setCurrnetColor] = useState<string>("black");

  function handleUseCard(card: Card) {
    setCurrentCard(card);
    setCurrnetColor(card.color);
    if (card.askForColor) {
      setShowColorPicker(true);
    } else {
      emitUseCard(card, card.color);
    }
  }

  function emitUseCard(card: Card | undefined, color: string) {
    console.log(card, color);
    socket.emit(
      "useCard",
      props.roomKey,
      card?.id,
      color,
      (response: ResponseEmit) => {
        if (response.succes) {
          console.log(response.message);
          props.setCards((prev) => prev.filter((c) => c.id !== card?.id));
        } else {
          console.log(response.message);
        }
      },
    );
  }

  useEffect(() => {
    socket.emit("getHand", props.roomKey);
    console.log("Chcę dostać kartę");
  }, []);

  useEffect(() => {
    socket.on("myHand", (response: ResponseMyHand) => {
      props.setCards(response.cards);
      console.log(response.cards);
    });
    return () => {
      socket.off("myHand");
    };
  }, []);

  return (
    //to jest tymaczsowe... Jak pewnie się domyślasz
    <div>
      {showColorPicker && (
        <ColorPicker
          onDecision={(ChosenColor: Color) => {
            setCurrnetColor(ChosenColor);
            emitUseCard(currentCard, ChosenColor);
            setShowColorPicker(false);
          }}
        />
      )}
      My current cards are:
      {props.myCards.map((card, index) => (
        <p key={index} onClick={() => handleUseCard(card)}>
          {card.name}-{card.color}
        </p>
      ))}
    </div>
  );
}
export default MyCards;
