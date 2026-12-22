import { Socket } from "socket.io";
import { Card } from "../game/Cards";

export class Player {
  name: string;
  socket: Socket;
  hand: Map<number, Card> = new Map(); // dlaczego jest to słownik zamiast array'a? nwm, ale na pewno nie chce mi się zmieniać całgo kodu
  numberStops: number = 0;
  constructor(socket: Socket, name: string) {
    this.name = name;
    this.socket = socket;
  }
}
