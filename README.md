# GradeDocente — Disponibilidade de Horários de Professores

Aplicativo web completo para professores informarem sua disponibilidade de horários de **segunda a sexta-feira** nos padrões da escola (**Educação Infantil**, **Fundamental I** e **Fundamental II**, incluindo **Dia de Dobra – só quarta**), com **Painel da Coordenação** protegido por senha e exportação para **Excel (.xlsx)** e **CSV**.

## Recursos incluídos

- **Portal do Professor (sem senha)**:
  - Cadastro de Nome completo, Disciplina(s), Contato (opcional) e Observações extras.
  - Seleção de **um ou mais segmentos** (Infantil, Fundamental I e/ou Fundamental II).
  - **Grades exatas**:
    - **Infantil**: 12 faixas (`08:15–08:45` até `10:50–11:30`).
    - **Fundamental I**: 5 faixas manhã (`08:10–11:50`) + 6 faixas tarde (`13:40–17:55`).
    - **Fundamental II**: 5 faixas manhã (`08:00–12:50`) + 2 faixas `13:50–14:40` e `14:40–15:30` (**Dia de Dobra – só quarta**, bloqueadas nos demais dias).
  - **Alerta visual de sobreposição**: detecta automaticamente faixas sobrepostas no Infantil (e entre segmentos diferentes) no mesmo dia.
  - Atalhos rápidos: clique no dia da semana ou no horário para marcar/desmarcar colunas e linhas inteiras.
  - Busca rápida para professores que já enviaram e desejam editar sua grade.
  - Comprovante de envio imprimível / salvável em PDF.

- **Painel da Coordenação (protegido por senha — padrão `coord2026`)**:
  - **Grade Consolidada interativa**: visualize por segmento, dia e horário todos os professores disponíveis, **arraste e solte** professores para movimentar horários dentro da disponibilidade oferecida por eles (com destaque verde automático), ou clique em qualquer célula para **mover, adicionar ou excluir** professores.
  - **Gestão individual de grade**: editor completo por professor com arrastar e soltar, clique para adicionar/excluir, comparação visual com a oferta original do professor e botão **Resetar para versão do professor**.
  - **Tags de Local de Aula**: atribua locais de aula a cada professor (com todos os espaços da escola pré-cadastrados e criação de novas tags personalizadas), filtre por local, veja alertas de professores no mesmo local no mesmo horário e exporte/importe os locais no Excel.
  - **Importação de planilhas Excel (`.xlsx`, `.xls`, `.csv`)**: importe **várias planilhas de uma vez** com pré-visualização e opção de mesclar ou substituir. Inclui botão para baixar a **Planilha Modelo em Grade (`modelo-grade-aulas-professor.xlsx`)** (1 planilha ou aba por professor, marcando com **`X`** apenas os horários em que o professor **dá aula**), além de aceitar planilhas em lista e matriz consolidada.
  - **Exportação Excel (.xlsx)** com 5 abas (Resumo, Grade Infantil, Grade Fund. I, Grade Fund. II e Base Detalhada para Tabela Dinâmica) + **CSV (Excel Brasil)** + **Backup/Restauração JSON**.

## Como rodar localmente

```bash
npm install
npm run dev
```

Abra o endereço exibido no terminal (normalmente `http://localhost:5173`).

## Como ativar o salvamento em nuvem (Firebase Firestore) e publicar online

Por padrão, o site funciona imediatamente salvando no navegador (`localStorage`). Para que todos os professores preencham de seus celulares/computadores e a coordenação receba tudo em tempo real:

1. Crie um projeto gratuito em [console.firebase.google.com](https://console.firebase.google.com).
2. Ative o **Cloud Firestore** no menu esquerdo.
3. Em **Configurações do projeto → Seus apps → Web**, copie as credenciais.
4. Copie `.env.example` para `.env` e preencha as variáveis `VITE_FIREBASE_*` (e opcionalmente `VITE_ADMIN_PASSWORD`).
5. Gere a versão de produção e publique (ex.: Firebase Hosting, Vercel ou Netlify):

```bash
npm run build
npx firebase-tools deploy
```
