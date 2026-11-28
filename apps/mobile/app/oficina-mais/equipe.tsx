import { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, RefreshControl, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import { abrirNoSite, urlDoSite } from '../../lib/links-site';
import { nomeFuncionario, ordenarEquipe } from '../../lib/oficina-mais';
import SoOficina from '../../components/oficina/SoOficina';

// Equipe da oficina no app (P5, 28/11), so leitura: nome, cargo, ativo, com ou sem acesso, especialidade e
// capacidade - o mesmo select e os mesmos textos de oficina/equipe/page.tsx do site. Criar, editar, dar acesso,
// nova senha e remover ficam no site (senha + /api/funcionarios so da dona): botao "Editar no site".
function EquipeOficinaScreen() {
  const { t, i18n } = useTranslation();
  const { oficina } = useAuth();
  const [lista, setLista] = useState<any[] | null>(null);
  const [erro, setErro] = useState(false);
  const [atualizando, setAtualizando] = useState(false);

  const carregar = useCallback(async () => {
    if (!oficina?.id) return;
    setErro(false);
    const { data, error } = await supabase.from('funcionarios').select('*, profile:profiles(nome, email, telefone)')
      .eq('oficina_id', oficina.id).order('created_at', { ascending: false });
    if (error) { console.warn('[equipe]', error.code, error.message); setErro(true); return; }
    setLista(ordenarEquipe((data as any[]) || []));
  }, [oficina?.id]);

  useEffect(() => { carregar(); }, [carregar]);
  const puxar = async () => { setAtualizando(true); await carregar(); setAtualizando(false); };

  return (
    <ScrollView className="flex-1 bg-gray-50" contentContainerStyle={{ padding: 16, paddingBottom: 32 }} testID="tela-equipe"
      refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxar} />}>
      <Text className="text-sm text-gray-600 mb-2">{t('oficinaMais.eq_noSite')}</Text>
      <Pressable onPress={() => abrirNoSite(urlDoSite(i18n.language, '/oficina/equipe'))} accessibilityRole="button" testID="equipe-editar-no-site"
        className="self-start border border-primary-600 rounded-lg px-4 py-2 mb-4">
        <Text className="text-primary-700 font-semibold">{t('oficinaMais.editarNoSite')}</Text>
      </Pressable>
      {erro ? (
        <Text className="text-red-700" testID="equipe-erro">{t('oficinaMais.erroCarregar')}</Text>
      ) : lista === null ? (
        <ActivityIndicator className="mt-6" />
      ) : !lista.length ? (
        <View className="bg-white rounded-xl border border-gray-200 p-6 items-center" testID="equipe-vazio">
          <Text className="text-gray-500 text-center">{t('oficinaMais.eq_vazio')}</Text>
        </View>
      ) : lista.map((f) => {
        const nome = nomeFuncionario(f) || t('oficinaMais.eq_semNome');
        const admin = f.cargo === 'admin';
        return (
          <View key={f.id} className="bg-white rounded-xl border border-gray-200 p-4 mb-3 flex-row gap-3" style={{ opacity: f.ativo ? 1 : 0.6 }} testID={`funcionario-${f.id}`}>
            <View className={`w-10 h-10 rounded-full items-center justify-center ${admin ? 'bg-emerald-100' : 'bg-blue-100'}`}>
              <Text className={`font-semibold text-sm ${admin ? 'text-emerald-700' : 'text-blue-700'}`}>{(nome || '?').charAt(0).toUpperCase()}</Text>
            </View>
            <View className="flex-1">
              <Text className="font-medium text-gray-900">{nome}</Text>
              <View className="flex-row flex-wrap gap-2 mt-1">
                <Text className={`px-2 py-0.5 rounded text-xs font-medium ${admin ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'}`}>
                  {t(`oficina.cargo_${f.cargo}`, { defaultValue: f.cargo })}
                </Text>
                {!f.ativo ? <Text className="px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600" testID={`funcionario-inativo-${f.id}`}>{t('oficinaMais.eq_inativo')}</Text> : null}
              </View>
              <Text className="text-sm text-gray-500 mt-1">
                {f.profile?.email || `${t('oficinaMais.eq_semAcesso')}${f.telefone ? ` · ${f.telefone}` : ''}`}
              </Text>
              {f.especialidade ? <Text className="text-xs text-gray-500 mt-0.5">{t('oficinaMais.eq_especialidade')}: {i18n.exists(`constants.tiposServico.${f.especialidade}`) ? t(`constants.tiposServico.${f.especialidade}`) : f.especialidade}</Text> : null}
              <Text className="text-xs text-gray-500 mt-0.5">
                {f.capacidade_maxima != null ? t('oficinaMais.eq_capacidade', { count: f.capacidade_maxima }) : t('oficinaMais.eq_capacidadeSemLimite')}
              </Text>
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

// I-11/I-12 (reteste 28/11): sem login -> login aqui e volta; motorista -> "esta tela e da oficina" (nunca gira para sempre)
export default function EquipeOficinaScreenRota() {
  return <SoOficina><EquipeOficinaScreen /></SoOficina>;
}
