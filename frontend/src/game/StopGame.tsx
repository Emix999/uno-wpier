import { socket } from "../socket";

export default function StopGame(props: { roomKey: number }) {
  function handleStopGame() {
    socket.emit("stopGame", props.roomKey);
  }

  return <button onClick={handleStopGame}>Stop game</button>;
}
