<script setup lang="ts">
import type { TableColumn } from '@/types/table'

/**
 * Tabel hasil. Kontainer bergulir horizontal pada layar sempit dan kolom pertama
 * tetap terlihat. Sel sudah berupa teks terformat dari pemanggil.
 */
defineProps<{ caption: string; columns: TableColumn[]; rows: Record<string, string>[] }>()
</script>

<template>
  <div class="overflow-x-auto rounded-lg border border-white/10">
    <table class="w-full min-w-max border-collapse text-sm">
      <caption class="sr-only">
        {{ caption }}
      </caption>
      <thead>
        <tr>
          <th
            v-for="(column, index) in columns"
            :key="column.key"
            scope="col"
            class="whitespace-nowrap border-b border-white/10 bg-permukaan px-3 py-2 font-semibold"
            :class="[
              column.align === 'right' ? 'text-right' : 'text-left',
              index === 0 ? 'sticky left-0 z-10 border-r' : '',
              column.emphasis ? 'text-aksen' : '',
            ]"
          >
            {{ column.label }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, rowIndex) in rows" :key="rowIndex" class="border-b border-white/5 last:border-b-0">
          <template v-for="(column, index) in columns" :key="column.key">
            <th
              v-if="index === 0"
              scope="row"
              class="sticky left-0 z-10 whitespace-nowrap border-r border-white/10 bg-permukaan px-3 py-2 text-left font-medium"
            >
              {{ row[column.key] }}
            </th>
            <td
              v-else
              class="whitespace-nowrap px-3 py-2"
              :class="[column.align === 'right' ? 'text-right' : 'text-left', column.emphasis ? 'font-semibold text-aksen' : '']"
            >
              {{ row[column.key] }}
            </td>
          </template>
        </tr>
      </tbody>
    </table>
  </div>
</template>