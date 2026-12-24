import { Socket } from "socket.io";
import { Player } from "../socket/createPlayer";
import { Card } from "./Cards";
import { deck } from "./Deck";
import { io } from "../server";
import {
  ResponseEmit,
  ResponseEndTurn,
  ResponseJoinGame,
  ResponseTakeCard,
} from "./Interfaces";
import { SocketEventMap } from "node:dgram";
import { Color } from "./Types";

export class Game {
  key: string;
  players: Player[] = [];
  currentPlayer: number;
  gameDeck: Card[];
  isGameStarted: boolean;
  cardOnTop: Card;
  // actionsThisTurn: number;
  numberOfStartingCards: number;
  hostIndex: number;
  currentCardColor: Color;
  cardPool: number;
  cardPoolFromThisTurn: number;
  numberToDeflect: number;
  numberStops: number;
  numberStopsFromThisTurn: number;
  changeDirection: boolean;
  direction: 1 | -1;
  areStartingHandsGiven: boolean;
  canPlayerTakeCard: boolean;
  wasThe1stCardPlayed: boolean;
  discardPile: Card[];

  constructor(key: string, player1: Player) {
    this.key = key;
    this.addPlayer(player1);
    this.currentPlayer = 0;
    this.gameDeck = [...deck];
    this.isGameStarted = false;
    this.cardOnTop = this.gameDeck[this.gameDeck.length - 1];
    // this.gameDeck.pop(); // po co to? a dobra już wiem, ale gdzieś jest jeszcze taki pop przez co w karty są usuwane
    // this.actionsThisTurn = 0;
    this.numberOfStartingCards = 7;
    this.hostIndex = 0;
    this.currentCardColor = this.cardOnTop.color;
    this.cardPool = 0;
    this.cardPoolFromThisTurn = 0;
    this.numberToDeflect = 0;
    this.numberStops = 0;
    this.numberStopsFromThisTurn = 0;
    this.changeDirection = false;
    this.direction = 1;
    this.areStartingHandsGiven = false;
    this.canPlayerTakeCard = true;
    this.wasThe1stCardPlayed = false;
    this.discardPile = [];
  }
  addPlayer(player: Player) {
    this.players.push(player);
  }

  updatePlayerList() {
    let list: string[] = [];
    for (let p of this.players) {
      list.push(p.name);
    }
    io.to(this.key).emit("playerListUpdate", list);
    return list;
  }

  // isActionCount() {
  //   return this.actionsThisTurn < 1;
  // }

  isDoingThisLegal(socket: Socket) {
    return (
      this.players[this.currentPlayer].socket.id == socket.id &&
      this.isGameStarted
    );
  }

  drawCard(player: Player, amount: number = 1) {
    for (let i = 0; i < amount; i++) {
      if (!this.gameDeck.length) {
        this.gameDeck = this.discardPile;
        this.discardPile = [];
        this.shuffleDeck();
      }
      const card = this.gameDeck[this.gameDeck.length - 1];
      this.gameDeck.pop();
      player.hand.set(card.id, card);
    }
  }

  takeCard(socket: Socket, callback: (response: ResponseTakeCard) => void) {
    if (!this.isDoingThisLegal(socket) || !this.canPlayerTakeCard) return;
    if (this.cardPool && !this.cardPoolFromThisTurn) {
      // jeśli lecą plusy w gracza to nie może od tego tak łatwo uciec
      this.endTurn(socket);
      return;
    }
    if (this.cardPoolFromThisTurn < this.numberToDeflect) {
      console.log("nie można tak, konwencja genewska tego zakazuje");
      return;
    }
    if (this.numberStops) {
      this.giveStopsPenalty(socket);
      return;
    }

    // jeśli ktoś się pyta dlaczego nie użyłem metody drawCard, bo typescript jest głupi
    if (!this.gameDeck) {
      this.gameDeck = this.discardPile;
      this.discardPile = [];
      this.shuffleDeck();
    }
    const card = this.gameDeck[this.gameDeck.length - 1];
    this.gameDeck.pop();
    this.players[this.currentPlayer].hand.set(card.id, card);
    callback({
      succes: true,
      message: "card teaken succesfully",
      card: card,
    });
    this.canPlayerTakeCard = false;
  }

  endTurn(socket: Socket) {
    console.log(socket.id);
    if (!this.isDoingThisLegal(socket)) return;
    if (this.cardPool && !this.cardPoolFromThisTurn) {
      // jeśli lecą plusy w gracza to nie może od tego tak łatwo uciec
      this.givePlusesPenalty(socket);
      return;
    }
    if (this.cardPoolFromThisTurn < this.numberToDeflect) {
      console.log("nie można tak, konwencja genewska tego zakazuje");
      return;
    }
    if (this.numberStops && !this.numberStopsFromThisTurn) {
      this.giveStopsPenalty(socket);
      return;
    }

    console.log(this.players[this.currentPlayer].hand.size);
    if (this.players[this.currentPlayer].hand.size === 0) {
      this.endGame(socket);
      return;
    }

    // fajne rzeczy związane z zmianą kierunku :)
    if (this.changeDirection) this.direction = this.direction === 1 ? -1 : 1;
    if (!(this.changeDirection && this.players.length === 2)) {
      if (this.direction === 1) {
        if (this.players.length - 1 == this.currentPlayer)
          this.currentPlayer = 0;
        else this.currentPlayer++;
      } else {
        if (0 == this.currentPlayer)
          this.currentPlayer = this.players.length - 1;
        else this.currentPlayer--;
      }
    }
    this.changeDirection = false;

    io.to(this.key).emit("turnEnded", {
      succes: true,
      message: "turn ended",
      id: this.currentPlayer,
      name: this.players[this.currentPlayer].name,
    });
    // this.actionsThisTurn = 0;
    this.numberToDeflect = this.cardPoolFromThisTurn;
    this.cardPoolFromThisTurn = 0;
    this.numberStops += this.numberStopsFromThisTurn;
    this.numberStopsFromThisTurn = 0;
    this.canPlayerTakeCard = true;
    this.wasThe1stCardPlayed = false;

    //tutaj jest początek tury następnego gracza
    if (!this.isItPossibleToDefend()) {
      this.givePlusesPenalty(this.players[this.currentPlayer].socket);
      return;
    }
    if (!this.isItPossibleToDefendAgainstStops()) {
      this.giveStopsPenalty(this.players[this.currentPlayer].socket);
      return;
    }
    if (this.players[this.currentPlayer].numberStops) {
      this.players[this.currentPlayer].numberStops--;
      this.endTurn(this.players[this.currentPlayer].socket);
    }
  }

  endGame(socket: Socket) {
    io.to(this.key).emit("endGame", {
      id: this.currentPlayer,
      name: this.players[this.currentPlayer].name,
    });
  }

  canYouPlayACard(socket: Socket, card: Card | undefined) {
    // jak wiadomo można zmienić ternarny operator w tym przypadku na zwykłe operacje logiczne ale wydaje mi się że mogłoby to juś być trochę zbyt nieczytelne
    // i oczywiście prettier wstawia nawiasy tam gdzie nie powinny być ale kod i tak działa dobrze... więc się nie dziw jeśli nie rozumiesz jednych nawiasów
    const result =
      (this.isDoingThisLegal(socket) &&
        (!this.numberToDeflect
          ? !this.numberStops
            ? (card?.color === "black" ||
                card?.color === this.currentCardColor ||
                card?.symbol === this.cardOnTop.symbol) &&
              !this.wasThe1stCardPlayed
            : card?.numberStops && !this.wasThe1stCardPlayed
          : card?.numberCards &&
            this.cardPoolFromThisTurn < this.numberToDeflect)) ||
      card?.symbol === this.cardOnTop.symbol;

    // console.log(card);
    // if (!this.isDoingThisLegal(socket)) console.log("nielegalność");
    // if (this.numberStops) {
    //   if (!card?.numberStops) console.log("nieskip");
    //   if (!this.isActionCount()) console.log("za dużo podczas nieskipu");
    // } else if (!this.numberToDeflect) {
    //   if (card?.color !== "black") console.log("nieczarny");
    //   if (card?.color !== this.currentCardColor) console.log("zły kolor");
    //   if (card?.symbol !== this.cardOnTop.symbol) console.log("zły symbol");
    //   if (!this.isActionCount()) console.log("za dużo kart");
    // }

    return result;
  }

  useCard(
    socket: Socket,
    cardId: number,
    color: Color,
    callback: (response: ResponseEmit) => void,
  ) {
    let card = this.players[this.currentPlayer].hand.get(cardId);

    if (!this.canYouPlayACard(socket, card) || !card) {
      callback({ succes: false, message: "card using error" });
      return;
    }
    this.players[this.currentPlayer].hand.delete(cardId);
    callback({ succes: true, message: "card used succesfully" });

    //to się dzieje już po czekach na to czy można zagrać kartę
    this.discardPile.push(this.cardOnTop);
    this.currentCardColor = color;
    this.createEffectOfCard(card);
    this.cardOnTop = card;
    io.to(this.key).emit("deckUpdate", this.cardOnTop);
    this.wasThe1stCardPlayed = true;
    this.canPlayerTakeCard = false;
  }

  createEffectOfCard(card: Card) {
    card.PlayMe(this);
  }

  isItPossibleToDefend() {
    let sumOfPluses = 0;
    for (let c of this.players[this.currentPlayer].hand.values()) {
      sumOfPluses += c.numberCards;
    }
    return sumOfPluses >= this.numberToDeflect;
  }

  isItPossibleToDefendAgainstStops() {
    for (const card of this.players[this.currentPlayer].hand.values()) {
      if (card.numberStops) return true;
    }
    return !this.numberStops;
  }

  givePlusesPenalty(socket: Socket) {
    console.log("kaar");
    let p = this.players[this.currentPlayer];
    this.drawCard(p, this.cardPool);
    this.sendPlayersHand(socket);
    this.cardPool = 0;
    this.numberToDeflect = 0;
    this.endTurn(socket);
  }

  giveStopsPenalty(socket: Socket) {
    console.log("kara");
    this.players[this.currentPlayer].numberStops += this.numberStops - 1;
    this.numberStops = 0;
    this.endTurn(socket);
  }

  sendPlayersHand(socket: Socket) {
    console.log(this.isDoingThisLegal(socket));
    if (!this.isDoingThisLegal(socket)) return;
    let p = this.players[this.currentPlayer];
    const hand = [...p.hand.values()];
    p.socket.emit("myHand", {
      succes: true,
      message: "Succesfully got hands of player",
      cards: hand,
    });
  }

  sendPlayersHandOnGameStart(socket: Socket) {
    for (const p of this.players) {
      if (p.socket === socket) {
        const hand = [...p.hand.values()];
        p.socket.emit("myHand", {
          succes: true,
          message: "Succesfully got hands of player",
          cards: hand,
        });
        return;
      }
    }
  }

  giveStartingCards(socket: Socket) {
    for (let pl of this.players) {
      if (pl.hand.size > 0) return;
    }
    console.log("usytawię karty dla graczy");
    // losowanie kart
    for (let i = 0; i < this.numberOfStartingCards; i++) {
      for (let p of this.players) {
        let card = this.gameDeck[this.gameDeck.length - 1];
        this.gameDeck.pop();
        p.hand.set(card.id, card);
      }
    }

    console.log("ustawiłem wszystkim graczom karty");
    this.sendPlayersHandOnGameStart(socket);
  }

  handleGivingCardsOnGameStart(socket: Socket) {
    if (!this.areStartingHandsGiven) {
      this.giveStartingCards(socket);
      this.areStartingHandsGiven = true;
    } else this.sendPlayersHandOnGameStart(socket);
  }

  // sendAllPlayersHand() {
  //   if (!this.isGameStarted) return;
  //   for (let p of this.players) {
  //     console.log("wysyłam karty do każdego gracza");
  //     const hand = [...p.hand.values()];
  //     console.log("to się dzieje");
  //     p.socket.emit("myHand", {
  //       succes: true,
  //       message: "Succesfully got hands of players",
  //       cards: hand,
  //     });
  //   }
  // }

  startGame(socket: Socket) {
    if (this.players[this.hostIndex].socket.id === socket.id) {
      this.shuffleDeck();
      this.cardOnTop = this.gameDeck[this.gameDeck.length - 1];
      io.to(this.key).emit("startingGame", this.cardOnTop);
      this.gameDeck.pop();
      this.isGameStarted = true;
    } else {
      socket.emit("cantStartGame");
    }
  }

  shuffleDeck() {
    let currentIndex = this.gameDeck.length;
    while (currentIndex != 0) {
      let randomIndex = Math.floor(Math.random() * currentIndex);
      currentIndex--;
      [this.gameDeck[currentIndex], this.gameDeck[randomIndex]] = [
        this.gameDeck[randomIndex],
        this.gameDeck[currentIndex],
      ];
    }
  }
}
