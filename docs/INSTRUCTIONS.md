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

### Trilha
- Tabuleiro de 3 quadrados, 24 pontos, 9 peças cada; brancas começam.
- Fase 1: coloque uma peça por vez num ponto livre. Fase 2: mova uma peça para um ponto vizinho livre (pelas linhas).
- Três peças suas em linha (trilha) tiram uma peça do rival, que não pode estar numa trilha, a menos que todas estejam.
- Com só 3 peças, você voa: pode ir para qualquer ponto livre.
- Perde quem fica com menos de 3 peças ou sem lance. Empate por tripla repetição ou 50 lances de cada lado sem captura.

### Batalha naval
- Mar de 8×8 a 30×30, com a frota proporcional ao tamanho; 2 a 4 jogadores.
- Cada um posiciona a frota no próprio celular (à mão ou aleatório). Os navios não podem se encostar, nem na diagonal.
- Na sua vez, escolha um adversário e dê um tiro. Navio afundado aparece para todos. Quem perde a frota inteira sai; vence a última frota de pé.

### Campo minado
- Abra as casas sem mina; o número diz quantas minas há em volta. Use a bandeira para marcar minas. Tocar num número com as bandeiras certas abre o resto em volta.
- Todos começam com uma área segura já aberta. Níveis: fácil 8×8 (10 minas), médio 12×12 (24), difícil 16×16 (40).
- Modos: **sozinho / juntos** (um campo, qualquer um joga), **corrida** (cada um com o mesmo campo no celular; vence quem limpar mais rápido, ou quem abriu mais casas) e **por vez** (um campo, uma casa por vez; quem pisa numa mina sai; vence o último de pé ou quem abriu mais casas).

### Resta 1
- Tabuleiro em cruz com 33 furos e o centro vazio. Uma peça pula outra vizinha (na horizontal ou vertical) para um furo vazio logo depois, e a peça pulada sai.
- Objetivo: deixar só uma peça (perfeito se for no centro).
- Modos: **sozinho / juntos**, **corrida** (vence quem deixar menos peças, depois o mais rápido) e **por vez** (vence quem fizer o último salto possível).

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

### Nine Men's Morris (Trilha)
- Three nested squares, 24 points, 9 pieces each; White starts.
- Phase 1: place one piece per turn on an empty point. Phase 2: move a piece along a line to a neighbouring empty point.
- Three of yours in a row (a mill) removes a rival piece, which must not be in a mill unless all of them are.
- Down to 3 pieces, you fly: move to any empty point.
- You lose with fewer than 3 pieces or no legal move. Draw by threefold repetition or 50 moves each without a capture.

### Naval battle
- Seas from 8×8 to 30×30, fleet scaled to the size; 2 to 4 players.
- Each player places their fleet on their own phone (by hand or at random). Ships may not touch, not even diagonally.
- On your turn, pick an opponent and fire one shot. Sunk ships are shown to everyone. A player whose whole fleet is sunk is out; the last fleet afloat wins.

### Minefield
- Open every square without a mine; a number tells how many mines touch it. Flag the mines you find. Tapping a number whose flags are all placed opens the rest around it.
- Everyone starts with a safe area already open. Levels: easy 8×8 (10 mines), medium 12×12 (24), hard 16×16 (40).
- Modes: **solo / together** (one field, anyone plays), **race** (everyone gets the same field on their phone; fastest clear wins, otherwise most squares opened) and **by turns** (one field, one square per turn; hit a mine and you're out; last one standing, or most squares opened, wins).

### Peg solitaire (Resta 1)
- A cross-shaped board with 33 holes and the centre empty. A peg jumps an orthogonal neighbour into the empty hole beyond it, and the jumped peg is removed.
- Goal: leave a single peg (perfect if it ends in the centre).
- Modes: **solo / together**, **race** (fewest pegs left wins, then the fastest) and **by turns** (whoever makes the last possible jump wins).
