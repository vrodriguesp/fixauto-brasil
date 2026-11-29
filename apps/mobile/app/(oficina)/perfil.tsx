import { useState } from 'react';
import { View, Text, Pressable, ScrollView, RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../lib/auth-context';
import { irAoLoginLimpo } from '../../lib/sair';
import { supabase } from '../../lib/supabase';
import { IDIOMAS, escolherIdioma, idiomaPeloSistema, abrirAjustesDeIdioma } from '../../lib/idiomas';
import { confirmar, avisar } from '../../lib/confirmar';
import { abrirNoSite, urlPerfilNoSite } from '../../lib/links-site';
import { API_BASE_URL } from '../../lib/api';
import { TIPOS_SERVICO } from '@fixauto/shared';
import { resumoPerfil } from '../../lib/oficina-mais';
import { cargoDaConta, podeVerPedidos } from '../../lib/permissoes-oficina';

// Perfil da oficina no app (27/11): quem esta logado, a oficina, idioma e sair. Os dados da oficina
// (endereco, horario, especialidades, fotos) continuam no site - aqui so o que a pessoa precisa no celular.
// P5 (28/11, decisao do dono: EDITAR o perfil fica no site): resumo so leitura (horario, almoco, recepcao, raio,
// capacidade, especialidades - lib/oficina-mais.ts resumoPerfil, mesmos padroes do perfil do site) + "Editar no
// site"; puxar para baixo rele a oficina (refreshProfile) depois de editar la. Links para Garantias, Avaliacoes
// e Equipe (app/oficina-mais/*) para dona e admin - o mecanico nao ve essas paginas no site (Navbar).
// "Excluir conta" (Apple 5.1.1(v) / Play; revisao Fable S6): a mesma rota do site (/api/conta/excluir, lib/excluir-conta.ts
// trata oficina: pedidos abertos cancelados, carro em servico bloqueia), igual ao perfil do motorista.
export default function PerfilOficinaScreen() {
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation();
  const { user, oficina, funcionario, signOut, refreshProfile } = useAuth();

  const handleTrocarIdioma = async (codigo: string) => {
    if (!user) return;
    await escolherIdioma(codigo);
    await supabase.from('profiles').update({ idioma: codigo }).eq('id', user.id);
    await refreshProfile();
  };
  const [excluindo, setExcluindo] = useState(false);
  const [atualizando, setAtualizando] = useState(false);
  const puxar = async () => { setAtualizando(true); try { await refreshProfile(); } finally { setAtualizando(false); } };
  const resumo = resumoPerfil(oficina);
  const verMais = podeVerPedidos(cargoDaConta(funcionario));
  const tituloServico = (v: string) => t(`constants.tiposServico.${v}`, { defaultValue: v });
  // especialidades na ordem do formulario do site (TIPOS_SERVICO); valor desconhecido vai no fim, cru
  const conhecidas = TIPOS_SERVICO.map((x: { value: string }) => x.value);
  const especialidades = [
    ...conhecidas.filter((v: string) => resumo.especialidades.includes(v)),
    ...resumo.especialidades.filter((v) => !conhecidas.includes(v)),
  ];
  const handleExcluir = () => {
    if (excluindo) return;
    confirmar(t('perfil.excluirConta'), `${t('oficina.excluirContaTexto')}

${t('oficina.excluirContaDetalhes')}

${t('perfil.excluirContaConfirmar')}`, [
      { text: t('common.cancelar'), style: 'cancel' },
      {
        text: t('perfil.excluirContaSim'), style: 'destructive', onPress: async () => {
          if (excluindo) return;
          setExcluindo(true);
          try {
            const { data: { session } } = await supabase.auth.getSession();
            const res = await fetch(`${API_BASE_URL}/api/conta/excluir`, {
              method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }, body: JSON.stringify({ confirmar: true }),
            });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) { avisar(t('perfil.excluirConta'), d.codigo === 'CARRO_EM_SERVICO' ? t('perfil.excluirContaEmServico') : t('perfil.excluirContaErro')); return; }
            avisar(t('perfil.excluirConta'), t('perfil.excluirContaFeita'));
            await signOut();
            irAoLoginLimpo();
          } catch {
            avisar(t('perfil.excluirConta'), t('perfil.excluirContaErro'));
          } finally {
            setExcluindo(false);
          }
        },
      },
    ]);
  };
  const handleSair = () => {
    confirmar(t('perfil.sair'), '', [
      { text: t('common.cancelar'), style: 'cancel' },
      { text: t('perfil.sair'), style: 'destructive', onPress: () => { signOut(); irAoLoginLimpo(); } },
    ]);
  };

  return (
    <ScrollView className="flex-1 bg-gray-50" contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 24 }}
      refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxar} />}>
      <Text className="text-2xl font-bold text-gray-900 mb-6">{t('perfil.titulo')}</Text>

      <View className="bg-white rounded-xl p-4 mb-4 border border-gray-200" testID="perfil-oficina">
        <View className="flex-row items-center gap-2 mb-1">
          <Ionicons name="storefront-outline" size={18} color="#1d4ed8" />
          <Text className="font-semibold text-gray-900 flex-1" numberOfLines={2}>{oficina?.nome_fantasia}</Text>
        </View>
        <Text className="text-gray-500 text-sm">{[oficina?.endereco, oficina?.cidade].filter(Boolean).join(', ')}</Text>
        {(oficina as any)?.ativa === false ? <Text className="mt-2 text-sm text-amber-900">{t('oficina.cadastroEmAnalise')}</Text> : null}
      </View>

      <View className="bg-white rounded-xl p-4 mb-6 border border-gray-200">
        <Text className="font-semibold text-gray-900">{user?.nome}</Text>
        <Text className="text-gray-500 text-sm">{user?.email}</Text>
        <Text className="text-gray-500 text-xs mt-1">{funcionario ? t(`oficina.cargo_${funcionario.cargo}`, { defaultValue: funcionario.cargo }) : t('oficina.dona')}</Text>
      </View>

      <Text className="text-sm font-medium text-gray-700 mb-2">{t('perfil.idioma')}</Text>
      {idiomaPeloSistema ? (
        <View className="mb-8">
          <Text className="text-gray-900 mb-1">{IDIOMAS.find((i) => i.code === i18n.language)?.label}</Text>
          <Text className="text-gray-500 text-sm mb-3">{t('perfil.idiomaAjustesDica')}</Text>
          <Pressable onPress={abrirAjustesDeIdioma} accessibilityRole="button" className="self-start border border-gray-300 rounded-lg px-4 py-2">
            <Text className="text-primary-700 font-medium">{t('perfil.idiomaAjustes')}</Text>
          </Pressable>
        </View>
      ) : (
        <View className="flex-row flex-wrap gap-2 mb-8">
          {IDIOMAS.map((idi) => (
            <Pressable key={idi.code} onPress={() => handleTrocarIdioma(idi.code)} accessibilityRole="button"
              className={`px-4 py-2 rounded-full border ${i18n.language === idi.code ? 'bg-primary-600 border-primary-600' : 'border-gray-300'}`}>
              <Text className={i18n.language === idi.code ? 'text-white' : 'text-gray-700'}>{idi.label}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {oficina ? (
        <View className="bg-white rounded-xl p-4 mb-4 border border-gray-200" testID="perfil-resumo">
          <Text className="font-semibold text-gray-900 mb-2">{t('oficinaMais.p_horario')}</Text>
          {resumo.dias.map((d) => (
            <View key={d.dia} className="flex-row justify-between py-0.5" testID={`perfil-dia-${d.dia}`}>
              <Text className="text-sm text-gray-700">{t(`oficinaMais.p_dia_${d.dia}`)}</Text>
              <Text className={`text-sm ${d.aberto ? 'text-gray-900' : 'text-gray-400'}`}>{d.aberto ? `${d.inicio}–${d.fim}` : t('oficinaMais.p_fechado')}</Text>
            </View>
          ))}
          {resumo.almoco ? (
            <View className="flex-row justify-between py-0.5" testID="perfil-almoco">
              <Text className="text-sm text-gray-700">{t('oficinaMais.p_almoco')}</Text>
              <Text className="text-sm text-gray-900">{resumo.almoco.inicio}–{resumo.almoco.fim}</Text>
            </View>
          ) : null}
          <Text className="font-semibold text-gray-900 mt-4 mb-1">{t('oficinaMais.p_recepcao')}</Text>
          <Text className="text-sm text-gray-700" testID="perfil-recepcao">
            {resumo.recepcao.modo === 'funcionamento' ? t('oficinaMais.p_recepcaoFuncionamento')
              : resumo.recepcao.modo === 'hora' ? `${t('oficinaMais.p_recepcaoHora')}: ${resumo.recepcao.hora}`
                : `${t('oficinaMais.p_recepcaoFaixa')}: ${resumo.recepcao.inicio}–${resumo.recepcao.fim}`}
          </Text>
          <View className="flex-row justify-between gap-2 mt-4" testID="perfil-raio">
            <Text className="text-sm text-gray-700 flex-1">{t('oficinaMais.p_raio')}</Text>
            <Text className="text-sm text-gray-900">{resumo.raioKm}</Text>
          </View>
          <View className="flex-row justify-between gap-2 mt-1" testID="perfil-capacidade">
            <Text className="text-sm text-gray-700 flex-1">{t('oficinaMais.p_capacidadeTotal')}</Text>
            <Text className="text-sm text-gray-900">{resumo.capacidadeTotal > 0 ? resumo.capacidadeTotal : t('oficinaMais.p_semLimite')}</Text>
          </View>
          <Text className="font-semibold text-gray-900 mt-4 mb-1">{t('oficinaMais.p_especialidades')}</Text>
          {especialidades.length ? (
            <View className="flex-row flex-wrap gap-2" testID="perfil-especialidades">
              {especialidades.map((v) => (
                <Text key={v} className="text-xs text-gray-800 bg-gray-100 rounded-full px-3 py-1">{tituloServico(v)}</Text>
              ))}
            </View>
          ) : <Text className="text-sm text-gray-500">{t('oficinaMais.p_semEspecialidades')}</Text>}
        </View>
      ) : null}

      <Text className="text-sm text-gray-600 mb-2">{t('oficina.dadosNoSite')}</Text>
      <Pressable onPress={() => abrirNoSite(urlPerfilNoSite(i18n.language))} accessibilityRole="button" testID="abrir-no-site-perfil" className="self-start border border-primary-600 rounded-lg px-4 py-2 mb-6"><Text className="text-primary-700 font-semibold">{t('oficinaMais.editarNoSite')}</Text></Pressable>

      {verMais ? (
        <View className="bg-white rounded-xl mb-6 border border-gray-200 overflow-hidden" testID="perfil-mais">
          {([
            { rota: '/oficina-mais/garantias', titulo: t('oficinaApp.tituloGarantias'), icone: 'shield-checkmark-outline', id: 'perfil-link-garantias' },
            { rota: '/oficina-mais/avaliacoes', titulo: t('oficinaApp.tituloAvaliacoes'), icone: 'star-outline', id: 'perfil-link-avaliacoes' },
            { rota: '/oficina-mais/equipe', titulo: t('oficinaApp.tituloEquipe'), icone: 'people-outline', id: 'perfil-link-equipe' },
          ] as const).map((l, i) => (
            <Pressable key={l.rota} onPress={() => router.push(l.rota)} accessibilityRole="button" testID={l.id}
              className={`flex-row items-center gap-3 px-4 py-4 ${i ? 'border-t border-gray-100' : ''}`}>
              <Ionicons name={l.icone} size={20} color="#1d4ed8" />
              <Text className="flex-1 text-gray-900 font-medium">{l.titulo}</Text>
              <Ionicons name="chevron-forward" size={18} color="#9ca3af" />
            </Pressable>
          ))}
        </View>
      ) : null}

      {/* "Kirjuta BipFixile" (dono 29/11, ponto 5): dona, admin e mecanico */}
      <Pressable onPress={() => router.push('/suporte')} accessibilityRole="button" testID="perfil-link-suporte" className="flex-row items-center gap-3 bg-white border border-gray-200 rounded-xl px-4 py-4 mb-6">
        <Ionicons name="help-buoy-outline" size={20} color="#1d4ed8" />
        <Text className="flex-1 text-gray-900 font-medium">{t('fixApp.sup_titulo')}</Text>
        <Ionicons name="chevron-forward" size={18} color="#9ca3af" />
      </Pressable>

      <Pressable onPress={handleSair} accessibilityRole="button" className="border border-red-300 rounded-lg py-4 items-center" testID="perfil-sair">
        <Text className="text-red-600 font-semibold">{t('perfil.sair')}</Text>
      </Pressable>

      <Text className="text-center text-xs text-gray-400 mt-6">
        BipFix {Constants.expoConfig?.version ?? ''}{!Updates.isEmbeddedLaunch && Updates.updateId ? ` · ${Updates.updateId.slice(0, 8)}` : ''}
      </Text>
      {/* longe do "Sair" (M12): zona propria, cinza, no fim da tela */}
      <View className="mt-10 pt-4 border-t border-gray-200 items-center">
        <Text className="text-xs text-gray-500 mb-1">{t('oficina.excluirContaAjuda')}</Text>
        <Pressable onPress={handleExcluir} disabled={excluindo} accessibilityRole="button" accessibilityState={{ disabled: excluindo }} className="py-3 px-4" style={{ opacity: excluindo ? 0.5 : 1 }} testID="perfil-excluir">
          <Text className="text-gray-500 underline">{t('perfil.excluirConta')}</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
