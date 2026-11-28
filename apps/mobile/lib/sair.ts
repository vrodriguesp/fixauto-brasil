import { router } from 'expo-router';

// OS1 (reteste 28/11): depois de sair e entrar com outra conta, Voltar podia mostrar telas da conta anterior (a pilha
// nao era limpa: router.replace so troca a tela de cima). Agora fecha as telas empilhadas antes de ir ao login.
export function irAoLoginLimpo() {
  try { if (router.canDismiss()) router.dismissAll(); } catch { /* sem pilha */ }
  router.replace('/(auth)/login');
}
