import { z } from 'zod';

export const ApplicationNamespaceSchema = z
  .string()
  .min(1)
  .describe(
    'Kubernetes namespace of the Argo CD Application itself (usually "argocd"). This can differ from the destination namespace of the resources it manages.'
  );

export const ResourceRefSchema = z.object({
  uid: z.string(),
  kind: z.string(),
  namespace: z.string(),
  name: z.string(),
  version: z.string(),
  group: z.string()
});

export const ApplicationSchema = z.object({
  metadata: z.object({
    name: z.string(),
    namespace: ApplicationNamespaceSchema
  }),
  spec: z.object({
    project: z.string(),
    source: z.object({
      repoURL: z.string(),
      path: z.string(),
      targetRevision: z.string()
    }),
    syncPolicy: z.object({
      syncOptions: z.array(z.string()),
      automated: z
        .object({
          prune: z.boolean(),
          selfHeal: z.boolean()
        })
        .optional(),
      retry: z.object({
        limit: z.number(),
        backoff: z.object({
          duration: z.string(),
          maxDuration: z.string(),
          factor: z.number()
        })
      })
    }),
    destination: z
      .object({
        server: z.string().optional(),
        namespace: z.string().optional(),
        name: z.string().optional()
      })
      .refine(
        (data: { server?: string; name?: string }) =>
          (!data.server && !!data.name) || (!!data.server && !data.name),
        {
          message: 'Only one of server or name must be specified in destination'
        }
      )
      .describe(
        `The destination of the application.
         Only one of server or name must be specified.`
      )
  })
});
