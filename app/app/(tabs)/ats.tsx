import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { fetchFromApi } from '../../src/api/client';
import { useAuth } from '../../src/context/AuthContext';
import { ATSFeedback } from '../../src/types';

export default function MobileAtsScreen() {
  const { token, profile } = useAuth();
  const [text, setText] = useState(
    profile?.bio ||
      (profile?.subjects?.length
        ? `Subjects: ${profile.subjects.join(', ')}. Experience: ${profile.experienceYears} years. Qualification: ${profile.highestQualification}.`
        : '')
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<ATSFeedback | null>(null);

  const handleScan = async () => {
    setError(null);
    if (!text.trim()) {
      setError('Paste your teaching resume summary or experience first.');
      return;
    }
    setLoading(true);
    try {
      const data = await fetchFromApi(
        '/ats/analyze',
        {
          method: 'POST',
          body: JSON.stringify({ resumeText: text }),
        },
        token
      );
      if (data?.success && data?.analysis) {
        setAnalysis(data.analysis);
      } else {
        setError(data?.message || 'Unable to analyze resume text right now.');
      }
    } catch (e: any) {
      setError(e?.message || 'Network error while analyzing.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.heroCard}>
        <View style={styles.heroBadge}>
          <Ionicons name="sparkles" size={14} color="#ea580c" />
          <Text style={styles.heroBadgeText}>AI Pedagogy & ATS Scanner</Text>
        </View>
        <Text style={styles.title}>ATS Resume Compatibility Check</Text>
        <Text style={styles.subtitle}>
          Scan your resume text against school & coaching recruitment filters, pedagogy keywords, and board exam achievements.
        </Text>
      </View>

      <TextInput
        style={styles.input}
        multiline
        numberOfLines={6}
        placeholder="Paste your teaching experience, subjects, board results, or resume text here..."
        placeholderTextColor="#94a3b8"
        value={text}
        onChangeText={setText}
      />

      {error && (
        <View style={styles.errorBox}>
          <Ionicons name="alert-circle" size={16} color="#dc2626" />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      <TouchableOpacity style={styles.btn} onPress={handleScan} disabled={loading}>
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <>
            <Ionicons name="analytics-outline" size={18} color="#fff" />
            <Text style={styles.btnText}>Calculate ATS Score</Text>
          </>
        )}
      </TouchableOpacity>

      {analysis && (
        <View style={styles.resultCard}>
          <View style={styles.scoreRow}>
            <View>
              <Text style={styles.gradeLabel}>ATS Grade</Text>
              <Text style={styles.grade}>{analysis.grade}</Text>
            </View>
            <View style={styles.scorePill}>
              <Text style={styles.score}>{analysis.overallScore} / 100</Text>
            </View>
          </View>
          <Text style={styles.summary}>{analysis.summary}</Text>

          <Text style={styles.sectionTitle}>
            Identified Keywords ({analysis.matchingKeywords?.length || 0})
          </Text>
          <View style={styles.tagWrap}>
            {(analysis.matchingKeywords || []).map((kw, i) => (
              <Text key={i} style={styles.tag}>
                {kw}
              </Text>
            ))}
          </View>

          <Text style={styles.sectionTitle}>Recommended Improvements</Text>
          {(analysis.recommendations || []).map((rec, i) => (
            <Text key={i} style={styles.bullet}>
              • {rec}
            </Text>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFDF9' },
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  heroCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: '#fed7aa',
    gap: 6,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: '#FFF3E8',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  heroBadgeText: { fontSize: 11, fontWeight: '800', color: '#ea580c' },
  title: { fontSize: 18, fontWeight: '900', color: '#0f172a' },
  subtitle: { fontSize: 12, color: '#64748b', lineHeight: 18 },
  input: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    padding: 14,
    fontSize: 13,
    minHeight: 130,
    textAlignVertical: 'top',
    color: '#0f172a',
  },
  btn: {
    backgroundColor: '#ea580c',
    borderRadius: 14,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  btnText: { color: '#ffffff', fontWeight: '800', fontSize: 14 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    padding: 10,
    borderRadius: 10,
  },
  errorText: { fontSize: 12, color: '#b91c1c', fontWeight: '600', flex: 1 },
  resultCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 10,
    marginTop: 6,
  },
  scoreRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  gradeLabel: { fontSize: 11, color: '#64748b', fontWeight: '700' },
  grade: { fontSize: 20, fontWeight: '900', color: '#0f172a' },
  scorePill: {
    backgroundColor: '#dcfce7',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  score: { fontSize: 16, fontWeight: '900', color: '#15803d' },
  summary: { fontSize: 12, color: '#475569', lineHeight: 18 },
  sectionTitle: { fontSize: 12, fontWeight: '800', color: '#1e293b', marginTop: 4 },
  tagWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: {
    backgroundColor: '#dcfce7',
    color: '#166534',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    fontSize: 11,
    fontWeight: '700',
  },
  bullet: { fontSize: 12, color: '#334155', lineHeight: 18 },
});
