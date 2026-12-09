# Clássicos — rules / regras

Written against `public/js/game-engine.js`. Everything here is enforced by the engine: illegal moves are never accepted.

## Português

**Como jogar.** Na tela principal, escolha o jogo e os lugares (Jogador ou Bot IA). Cada jogador escaneia o próprio QR e joga pelo celular: toque numa peça sua (as que podem jogar ficam marcadas) e depois no destino. Também dá para jogar tocando direto na tela principal.

### Xadrez
- Brancas (lugar 1) começam. Regras completas da FIDE para lances: roque (o rei não pode estar, passar ou cair em xeque), *en passant* só no lance seguinte, promoção com escolha de peça.
- Fim: xeque-mate vence. Empate por afogamento, tripla repetição, regra dos 50 lances, material insuficiente ou acordo.
- Cada jogador pode propor empate ou desistir. Revanche troca as cores.

### Damas (regras brasileiras)
- Tabuleiro 8×8, 12 peças cada, casas escuras, brancas começam.
- Pedras andam uma casa na diagonal para a frente e **capturam para a frente e para trás**.
- **Dama voadora:** anda e captura a qualquer distância na diagonal, podendo parar em qualquer casa livre depois da peça capturada.
- **Captura obrigatória e pela maior quantidade:** se houver captura, é obrigatório fazer a que toma mais peças. As peças capturadas só saem no fim do lance e não podem ser puladas duas vezes.
- A pedra só vira dama se **terminar** o lance na última fileira.
- Fim: vence quem deixa o adversário sem peças ou sem lances. Empate por tripla repetição ou 20 lances seguidos só de damas, sem captura, de cada lado.
- Lances de captura em sequência: toque em cada casa de pouso, uma por vez.

### Dominó
- Duplo-seis (28 pedras), 2 a 4 jogadores, 7 pedras cada; o resto forma o monte.
- Primeira rodada: quem tem a maior dobrada (ou, sem dobradas, a pedra mais alta) abre com ela. Nas seguintes, quem venceu a rodada anterior abre com qualquer pedra.
- Na sua vez, encaixe uma pedra numa das pontas. Sem pedra que encaixe, **compre** do monte até poder jogar; com o monte vazio, **passe**.
- Quem bate (fica sem pedras) marca a soma dos pontos das mãos dos adversários. Se ninguém puder jogar (jogo trancado), vence a mão com menos pontos e marca a soma dos adversários; empate na tranca não pontua.
- A partida vai até 50, 100 ou 150 pontos (padrão 100). Suas pedras só aparecem no seu celular; na tela principal, use "Mostrar minhas pedras" para jogar sem celular.

### Gamão
- 15 peças cada. Brancas andam do 24 para o 1 e retiram depois do 1; pretas no sentido oposto. Abertura: um dado para cada lado, o maior começa usando os dois.
- Cada dado move uma peça esse número de casas para uma casa livre, sua ou com uma só peça adversária (que é capturada e vai para a barra). Dados iguais valem quatro movimentos.
- Peça na barra precisa entrar antes de qualquer outro movimento.
- É obrigatório usar o máximo de dados possível; se só um puder ser usado, tem que ser o maior.
- Retirada só com as 15 peças na casa final: dado exato, ou maior que a peça mais distante.
- Vitória simples vale 1, gammon (o adversário não retirou nenhuma) 2, backgammon (nenhuma retirada e peça na barra ou na sua casa final) 3. Cubo de dobra: próxima versão.

## English

**How to play.** On the main screen, pick the game and the seats (Player or AI bot). Each player scans their own QR code and plays from their phone: tap one of your pieces (pieces that can move are marked), then the destination. You can also play by tapping the main screen.

### Chess
- White (seat 1) moves first. Full FIDE move rules: castling (the king may not be in, pass through or land in check), en passant on the very next move only, promotion with a choice of piece.
- End: checkmate wins. Draw by stalemate, threefold repetition, the fifty-move rule, insufficient material or agreement.
- Either player may offer a draw or resign. A rematch swaps colours.

### Checkers (Brazilian rules)
- 8×8 board, 12 pieces each on the dark squares, White moves first.
- Men move one square diagonally forward and **capture forwards and backwards**.
- **Flying kings:** move and capture any distance along a diagonal, landing on any empty square beyond the captured piece.
- **Capturing is mandatory, and you must take the most pieces possible.** Captured pieces are removed at the end of the move and can't be jumped twice.
- A man is crowned only if it **ends** its move on the far row.
- End: you win when the opponent has no pieces or no legal move. Draw by threefold repetition or 20 king-only moves each without a capture.
- Multi-capture moves: tap each landing square in turn.

### Dominoes
- Double-six set (28 tiles), 2 to 4 players, 7 tiles each; the rest is the boneyard.
- First round: whoever holds the highest double (or, with no doubles dealt, the highest tile) opens with it. Later rounds: the previous round's winner leads any tile.
- On your turn, match a tile to either end. If nothing fits, **draw** from the boneyard until you can play; once it's empty, **pass**.
- Going out scores the total pips left in the opponents' hands. If nobody can play (a blocked game), the lowest hand wins and scores the opponents' total; a tied block scores nothing.
- The match runs to 50, 100 or 150 points (default 100). Your tiles show only on your phone; on the main screen, use "Show my tiles" to play without a phone.

### Backgammon
- 15 checkers each. White moves from 24 down to 1 and bears off past 1; Black moves the other way. Opening: one die each, the higher die starts and plays both.
- Each die moves one checker that many points to an open point: empty, your own, or holding a single opposing checker (a blot), which is hit and goes to the bar. Doubles give four moves.
- A checker on the bar must enter before anything else moves.
- You must use as many dice as possible; if only one can be used, it must be the larger.
- Bear off only with all 15 checkers home: by exact number, or with a higher die from your furthest checker.
- A single game scores 1, a gammon (the loser bore off none) 2, a backgammon (none off and a checker on the bar or in the winner's home) 3. Doubling cube: next version.
