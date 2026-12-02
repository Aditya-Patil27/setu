{{- define "setu.name" -}}setu{{- end -}}

{{- define "setu.fullname" -}}
{{- if .Values.fullnameOverride -}}{{- .Values.fullnameOverride | trunc 40 | trimSuffix "-" -}}
{{- else -}}{{- .Release.Name | trunc 40 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}

{{- define "setu.labels" -}}
app.kubernetes.io/name: setu
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" }}
{{- end -}}

{{/* Selector labels: call with (dict "root" $ "component" "gateway") */}}
{{- define "setu.selector" -}}
app.kubernetes.io/name: setu
app.kubernetes.io/instance: {{ .root.Release.Name }}
app.kubernetes.io/component: {{ .component }}
{{- end -}}

{{/* Image reference: call with (dict "root" $ "name" "gateway") */}}
{{- define "setu.image" -}}
{{- $r := .root.Values.image.registry -}}
{{- if $r -}}{{ printf "%s/setu-%s:%s" (trimSuffix "/" $r) .name .root.Values.image.tag }}
{{- else -}}{{ printf "setu-%s:%s" .name .root.Values.image.tag }}{{- end -}}
{{- end -}}

{{- define "setu.configmap" -}}{{ include "setu.fullname" . }}-config{{- end -}}

{{- define "setu.secret" -}}
{{- if .Values.secrets.existingSecret -}}{{ .Values.secrets.existingSecret }}{{- else -}}{{ include "setu.fullname" . }}-secrets{{- end -}}
{{- end -}}

{{- define "setu.postgresHost" -}}
{{- if .Values.postgres.enabled -}}{{ include "setu.fullname" . }}-postgres{{- else -}}{{ required "postgres.externalHost is required when postgres.enabled=false" .Values.postgres.externalHost }}{{- end -}}
{{- end -}}

{{- define "setu.natsUrl" -}}
{{- if .Values.nats.enabled -}}nats://{{ include "setu.fullname" . }}-nats:4222{{- else -}}{{ required "nats.externalUrl is required when nats.enabled=false" .Values.nats.externalUrl }}{{- end -}}
{{- end -}}

{{- define "setu.s3Endpoint" -}}
{{- if .Values.seaweedfs.enabled -}}http://{{ include "setu.fullname" . }}-s3:8333{{- else -}}{{ required "seaweedfs.externalEndpoint is required when seaweedfs.enabled=false" .Values.seaweedfs.externalEndpoint }}{{- end -}}
{{- end -}}

{{/* Pod-level hardening shared by app pods. */}}
{{- define "setu.podSecurity" -}}
runAsNonRoot: true
runAsUser: 1000
runAsGroup: 1000
seccompProfile:
  type: RuntimeDefault
{{- end -}}

{{- define "setu.containerSecurity" -}}
allowPrivilegeEscalation: false
readOnlyRootFilesystem: {{ .readOnly }}
capabilities:
  drop: ["ALL"]
{{- end -}}

{{/* Prometheus scrape annotations: call with port */}}
{{- define "setu.scrapeAnnotations" -}}
prometheus.io/scrape: "true"
prometheus.io/port: {{ . | quote }}
prometheus.io/path: "/metrics"
{{- end -}}

{{/* secretKeyRef env entries: call with (dict "root" $ "keys" (list "A" "B")) */}}
{{- define "setu.secretEnv" -}}
{{- range .keys }}
- name: {{ . }}
  valueFrom:
    secretKeyRef:
      name: {{ include "setu.secret" $.root }}
      key: {{ . }}
{{- end }}
{{- end -}}
